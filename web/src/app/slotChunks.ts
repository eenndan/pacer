// The chunks boot.ts fetches before anything of the view asks for them, and lazySlots.tsx puts in place; each once.
import type { ComponentType } from 'preact'

type VideoMod = { default: ComponentType }
type ExportMod = { default: ComponentType<{ autoStart?: boolean }> }
type SectorsMod = typeof import('./Sectors')
type MapLineMod = typeof import('./MapLine')
let videoP: Promise<VideoMod> | null = null, exportP: Promise<ExportMod> | null = null, sectorsP: Promise<SectorsMod> | null = null, mapLineP: Promise<MapLineMod> | null = null
export const loadVideo = (): Promise<VideoMod> => (videoP ??= import('./VideoPanel'))
export const loadExport = (): Promise<ExportMod> => (exportP ??= import('./ExportPanel'))
export const loadSectors = (): Promise<SectorsMod> => (sectorsP ??= import('./Sectors'))
export const loadMapLine = (): Promise<MapLineMod> => (mapLineP ??= import('./MapLine'))
