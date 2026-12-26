/**
 * @name RecipeEditorPage
 * @description 配方编辑、独立试产与启用
 * @author Codex
 * @date 2026/12/19 23:55
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowLeftOutlined, ExclamationCircleFilled } from '@ant-design/icons'
import { Alert, App, Button, Card, Form, Modal, Skeleton, Space, Tabs, Tag, Typography } from 'antd'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, toNamePath } from '@/api/client'
import {
  getApp, getRecipe, markRecipeReady, selectRecipe, trialRecipe, updateRecipe,
} from '@/api/endpoints'
import { qk } from '@/api/queryKeys'
import type { ImageRatio, Layout, SubmitJobRequest, UpdateRecipeRequest } from '@/api/types'
import { useApiError } from '@/hooks/useApiError'
import { CopyGuardContext } from '@/components/preview/CopyGuardContext'
import { BasicSection, MaterialSection, MaterialSource, ReviewSection } from './sections'
import StageSection from './StageSection'
import IllustrationSection from './IllustrationSection'
import DeliverySection, { CheckSection } from './DeliverySection'
import './editor.css'
import TrialCard from './TrialCard'
import { RECIPE_STEPS, type SectionKey, formFieldOf, sectionOfField } from './fieldVisibility'
import { imageForm, imageSetting, ratioAfterLayoutChange, toFormValues, toPayload, trialVariables, usesPainter } from './formMapping'
import { useEnums } from '@/hooks/useEnums'
import { brand } from '@/theme'
import { useSession } from '@/session/SessionContext'
import { ROLE_LABEL } from '@/session/permissions'

/**
 * 左侧是固定的生产步骤，中间按当前配方显示设置，右侧保留上次试产的实际结果。
 *
 * 关键点：**所有块共用一个 Form**，切换分类只切换显示（display:none 而不是卸载）。
 * 这样 422 返回跨块的一批字段错误时，一次 setFields 就能全部标红——包括当前没显示的块。
 */
export default function RecipeEditorPage() {
  const { appId = '', recipeId = '' } = useParams()
  return <RecipeEditor key={`${appId}/${recipeId}`} appId={appId} recipeId={recipeId} />
}

function RecipeEditor({ appId, recipeId }: { appId: string; recipeId: string }) {
  const navigate = useNavigate()
  const { can, space } = useSession()
  const qc = useQueryClient()
  const { message, modal } = App.useApp()
  const handleError = useApiError()

  const [form] = Form.useForm()
  const { label } = useEnums()
  const [params] = useSearchParams()
  const [section, setSection] = useState<SectionKey>(() => params.get('open') === 'illustration' ? 'illustration' : 'generation')
  const [errorSections, setErrorSections] = useState<Set<SectionKey>>(new Set())
  const [readyHint, setReadyHint] = useState<string | null>(null)
  const [copyDirty, setCopyDirty] = useState(false)
  const [imageOptions, setImageOptions] = useState(false)

  const { data: app } = useQuery({
    queryKey: qk.app(appId),
    queryFn: () => getApp(appId),
    enabled: Boolean(appId),
  })

  const { data: recipe, isLoading, isError, refetch } = useQuery({
    queryKey: qk.recipe(appId, recipeId),
    queryFn: () => getRecipe(appId, recipeId),
    enabled: Boolean(appId && recipeId),
  })

  // Watch 也覆盖「用这一版」、@ 能力、MCP 动作等程序写入的改动。
  const values = Form.useWatch([], { form, preserve: true }) as ReturnType<typeof toFormValues> | undefined
  const layout = values?.layout ?? recipe?.layout ?? 'note'
  const images = values?.illustration ?? imageForm(recipe?.illustration)
  const drawing = imageSetting(images)
  const dirty = Boolean(can.edit && recipe && values?.illustration &&
    JSON.stringify(toPayload(values, recipe)) !== JSON.stringify(toPayload(toFormValues(recipe), recipe)))
  const leavingAfterSave = useRef(false)
  const blocker = useBlocker(({ nextLocation }) =>
    (copyDirty || (dirty && !leavingAfterSave.current)) && nextLocation.pathname !== '/login')
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const isSelected = Boolean(recipe && app?.selectedRecipeId === recipe.recipeId)

  const revealImageOptions = (field: string) => {
    if (sectionOfField(field) !== 'illustration') return false
    if (field === 'illustration.assetIds') return !drawing.methods?.length
    return !['illustration.enabled', 'illustration.methods', 'illustration.imageCount', 'illustration.inlineCount'].includes(field)
  }

  /** 把 422 的 errors[] 一次全部标红，并跳到第一个出错的段。 */
  const applyFieldErrors = (err: ApiError) => {
    const list = err.errors?.length
      ? err.errors
      : err.field
        ? [{ field: err.field, message: err.message }]
        : []
    if (!list.length) return false

    form.setFields(
      list.map((e) => ({ name: toNamePath(formFieldOf(e.field)), errors: [e.message] })),
    )
    const secs = new Set(list.map((e) => sectionOfField(e.field)))
    if (list.some((e) => revealImageOptions(e.field))) setImageOptions(true)
    setErrorSections(secs)
    setSection(sectionOfField(list[0].field))
    // Agent 和能力控件没有独立的表单错误区。
    if (/^aiSetting\.(agents|grants|actions)\./.test(list[0].field)) message.warning(list[0].message)
    return true
  }

  const save = useMutation({
    mutationFn: async ({ payload, enable }: { payload: UpdateRecipeRequest; enable: boolean }) => {
      setReadyHint(null)
      const saved = await updateRecipe(appId, recipeId, payload)
      qc.setQueryData(qk.recipe(appId, recipeId), saved)
      const { illustration, ...updated } = toFormValues(saved)
      form.setFieldsValue(updated)
      // setFieldsValue 会合并对象，保存后已移除的素材和图型不能残留在表单内。
      form.setFieldValue('illustration', illustration)
      setErrorSections(new Set())
      if (!enable) return saved
      try {
        if (saved.status !== 'ready') {
          qc.setQueryData(qk.recipe(appId, recipeId), await markRecipeReady(appId, recipeId))
        }
        return await selectRecipe(appId, recipeId)
      } catch (err) {
        setReadyHint('改动已保存，但未能启用。请检查配方后再试。')
        throw err
      }
    },
    onSuccess: (r, { enable }) => {
      if (!enable) {
        message.success(isSelected ? '已保存，之后的生产将使用新设置' : '已保存')
        return
      }
      message.success(`「${r.name}」已启用，之后的生产都会用它`)
      leavingAfterSave.current = true
      navigate(`/apps/${appId}/recipes`)
    },
    onError: (err) => {
      if (err instanceof ApiError && applyFieldErrors(err)) return
      handleError(err)
    },
    onSettled: (_, __, { enable }) => {
      qc.invalidateQueries({ queryKey: qk.recipes(appId) })
      if (enable) qc.invalidateQueries({ queryKey: qk.app(appId) })
    },
  })

  const validate = async () => {
    try {
      await form.validateFields()
    } catch {
      const errors = form.getFieldsError().filter((field) => field.errors.length)
      const sections = errors.map((field) => sectionOfField(field.name.join('.')))
      if (errors.some((field) => revealImageOptions(field.name.join('.')))) setImageOptions(true)
      setErrorSections(new Set(sections))
      if (sections[0]) setSection(sections[0])
      message.warning(errors[0]?.errors[0] ?? '请检查表单')
      return
    }
    setErrorSections(new Set())
    return toPayload(form.getFieldsValue(true), recipe)
  }

  const submit = async (enable: boolean) => {
    if (save.isPending) return
    const payload = await validate()
    if (!payload) return
    if (enable && app?.selectedRecipeId && !isSelected) {
      modal.confirm({
        title: '启用这份配方？',
        content: '之后的生产会改用这份配方，已经在跑的任务不受影响。',
        okText: '启用',
        cancelText: '取消',
        onOk: () => save.mutateAsync({ payload, enable }).catch(() => {}),
      })
      return
    }
    save.mutate({ payload, enable })
  }

  const trial = async (input: Pick<SubmitJobRequest, 'topic' | 'variables' | 'sourceText'>) => {
    const settings = await validate()
    if (!settings) return
    try {
      return await trialRecipe(appId, recipeId, settings, input)
    } catch (err) {
      if (err instanceof ApiError && err.field !== 'topic' && applyFieldErrors(err)) return
      throw err
    }
  }

  const pending = save.isPending

  if (isError && !recipe) {
    return <Alert type="error" title="无法读取配方" action={<Button onClick={() => refetch()}>重新加载</Button>} />
  }
  if (isLoading || !recipe) {
    return <Card><Skeleton active paragraph={{ rows: 8 }} /></Card>
  }

  const sourceMode = values?.materialSpec?.sourceMode ?? recipe.materialSpec.sourceMode
  const revisions = values?.reviewPolicy?.autoRevisionCount ?? recipe.reviewPolicy.autoRevisionCount
  const summary = {
    basic: label('layout', layout),
    retrieval: { automatic: '自动检索', user_first: '自备优先', user_only: '仅用自备' }[sourceMode],
    generation: drawing.enabled ? `配图 ${drawing.imageCount} 张` : '纯文字',
    review: revisions ? `返修 ${revisions} 次` : '不返修',
    delivery: '成品包',
  }
  const active = RECIPE_STEPS.find(({ sections }) => sections.some((key) => key === section))
  const tabLabels: Partial<Record<SectionKey, string>> = {
    generation: layout === 'note' ? '笔记文案' : '文章正文',
    illustration: drawing.enabled ? `配图 · ${drawing.imageCount} 张` : '配图 · 关闭',
    review: '草稿检查与返修',
    check: '成品检查',
  }
  const errorIcon = <ExclamationCircleFilled aria-label="设置有误" style={{ color: brand.danger }} />

  return (
    <div className="recipe-editor">
      <Modal open={blocker.state === 'blocked'} zIndex={1600}
        title={copyDirty ? dirty ? '配方和副本都有未保存的改动' : '副本有未导出的修改' : '配方有未保存的改动'}
        okText="放弃改动并离开" cancelText="继续编辑" okButtonProps={{ danger: true }}
        onOk={() => blocker.proceed?.()} onCancel={() => blocker.reset?.()}>
        离开后将丢失本次改动，试产记录仍会保留。
      </Modal>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', marginBottom: 18, gap: 12 }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate(`/apps/${appId}/recipes`)}
        >
          返回应用配方
        </Button>
        <Typography.Title level={4} style={{ margin: 0, overflowWrap: 'anywhere' }}>
          {recipe.name}
        </Typography.Title>
        {isSelected ? (
          <Tag color="success" variant="filled">● 使用中</Tag>
        ) : recipe.status === 'ready' ? (
          <Tag color="blue" variant="filled">就绪</Tag>
        ) : (
          <Tag variant="filled">草稿</Tag>
        )}
        <Tag variant="outlined" style={{ cursor: 'pointer' }} onClick={() => setSection('basic')}>
          {label('layout', layout)}
        </Tag>
        {!can.edit && <Tag variant="filled">只读</Tag>}
        {can.edit && <Space style={{ marginLeft: 'auto' }}>
          {dirty && <span className="recipe-note">未保存</span>}
          <Button type={isSelected ? 'primary' : 'default'} loading={pending && !save.variables?.enable} onClick={() => submit(false)} disabled={pending}>
            保存
          </Button>
          {!isSelected && <Button
            type="primary"
            loading={pending && save.variables?.enable}
            onClick={() => submit(true)}
            disabled={pending || !app}
          >
            保存并启用
          </Button>}
        </Space>}
      </div>

      {!can.edit && (
        <Alert
          type="info"
          showIcon
          title={`你在这个空间是「${ROLE_LABEL[space.role]}」，可以用已就绪的配方生产，不能修改。需要改动请联系空间管理员。`}
          style={{ marginBottom: 16 }}
        />
      )}

      {readyHint && (
        <Alert
          type="warning"
          showIcon
          closable
          title={readyHint}
          onClose={() => setReadyHint(null)}
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="recipe-grid">
        <Card className="recipe-steps" styles={{ body: { padding: 8 } }}>
          <nav className="recipe-nav" aria-label="配方步骤">
            {RECIPE_STEPS.map((step) => {
              const first = step.sections[0]
              const error = step.sections.find((key) => errorSections.has(key))
              return (
                <button type="button" key={first} aria-current={active === step ? 'step' : undefined}
                  onClick={() => setSection(error ?? (active === step ? section : first))}>
                  <span>{step.label}</span>
                  {error ? errorIcon : <small>{summary[first]}</small>}
                </button>
              )
            })}
          </nav>
        </Card>

        <Form
          className="recipe-fields"
          form={form}
          initialValues={toFormValues(recipe)}
          layout="vertical"
          disabled={!can.edit || pending}
          requiredMark
          scrollToFirstError
          onFieldsChange={(_, fields) => {
            if (!errorSections.has('illustration')) return
            if (fields.some((field) => field.errors?.length && sectionOfField(field.name.join('.')) === 'illustration')) return
            setErrorSections((current) => {
              const next = new Set(current)
              next.delete('illustration')
              return next
            })
          }}
          onValuesChange={(changed: { layout?: Layout }) => {
            setReadyHint(null)
            // 换版式时，图片比例还是旧版式的默认值就跟着换
            if (!changed.layout) return
            const ratio = form.getFieldValue(['illustration', 'imageRatio']) as ImageRatio | undefined
            const next = ratioAfterLayoutChange(layout, changed.layout, ratio)
            if (next !== ratio) form.setFieldValue(['illustration', 'imageRatio'], next)
          }}
        >
          {/* 用 display:none 而不是卸载——保持所有字段挂载，这样 setFields 能标红当前没显示的块 */}
          <Card style={{ display: section === 'basic' ? 'block' : 'none' }}>
            <BasicSection />
          </Card>
          {active && active.sections.length > 1 && (
            <Tabs activeKey={section} onChange={(key) => setSection(key as SectionKey)}
              items={active.sections.map((key) => ({
                key, label: tabLabels[key], icon: errorSections.has(key) ? errorIcon : undefined,
              }))} />
          )}
          <div style={{ display: section === 'retrieval' ? 'block' : 'none' }}>
            <MaterialSource />
            {/* 不联网时保留检索配置。后端仍校验来源冲突等字段，出错时需展开供用户修正。 */}
            <div hidden={sourceMode === 'user_only' && !errorSections.has('retrieval')}>
              <StageSection stage="retrieval" appType={recipe.appType} recipeName={recipe.name} appTypeName={recipe.appTypeName}>
                <MaterialSection form={form} />
              </StageSection>
            </div>
          </div>
          <div style={{ display: section === 'generation' ? 'block' : 'none' }}>
            <StageSection stage="generation" appType={recipe.appType} recipeName={recipe.name} appTypeName={recipe.appTypeName} />
          </div>
          <div style={{ display: section === 'review' ? 'block' : 'none' }}>
            <StageSection stage="review" appType={recipe.appType} recipeName={recipe.name} appTypeName={recipe.appTypeName}>
              <ReviewSection drawing={drawing.enabled} />
            </StageSection>
          </div>
          <div style={{ display: section === 'illustration' ? 'block' : 'none' }}>
            <IllustrationSection images={images} layout={layout} disabled={!can.edit || pending}
              expanded={imageOptions} onExpand={setImageOptions} />
          </div>
          {section === 'check' && (
            <Card>
              <CheckSection images={images} layout={layout} onSelect={setSection} />
            </Card>
          )}
          {section === 'delivery' && (
            <Card>
              <DeliverySection images={images} layout={layout} onSelect={setSection} />
            </Card>
          )}
        </Form>

        <CopyGuardContext.Provider value={setCopyDirty}>
        <div className="recipe-trial">
          <TrialCard
            key={`${space.spaceId}:${appId}:${recipeId}`}
            userOnly={sourceMode === 'user_only'}
            dirty={dirty}
            pending={pending}
            active={isSelected}
            onTrial={can.edit ? trial : undefined}
            prompts={values?.aiSetting?.prompts ?? recipe.aiSetting?.prompts}
            onAdopt={can.edit ? ({ stage, text }) => {
              form.setFieldValue(['aiSetting', 'prompts', stage], text)
              if (stage === 'illustration') setImageOptions(true)
              setSection(stage)
              setReadyHint(null)
              message.success('已带入提示词，未自动保存')
            } : undefined}
            appId={appId}
            recipeId={recipeId}
            ready={recipe.status === 'ready'}
            layout={layout}
            drawing={drawing}
            variables={trialVariables(values?.aiSetting?.prompts ?? recipe.aiSetting?.prompts,
              drawing.enabled && usesPainter(drawing.methods), sourceMode)}
          />
        </div>
        </CopyGuardContext.Provider>
      </div>
    </div>
  )
}
