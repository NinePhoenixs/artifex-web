/**
 * @name CopyGuardContext
 * @description 配方页有自己的离开提醒，副本编辑共用同一个路由拦截器
 * @author Codex
 * @date 2026/12/20
 */
import { createContext } from 'react'

export const CopyGuardContext = createContext<((dirty: boolean) => void) | null>(null)
