import type { InjectionKey } from 'vue'

export interface ViewedPicture {
  src: string
  title: string
}

export type ViewPicture = (picture: ViewedPicture, from?: HTMLImageElement | null) => void

const key: InjectionKey<ViewPicture> = Symbol('picture-viewer')

export function providePictureViewer(view: ViewPicture) {
  provide(key, view)
}

export function usePictureViewer(): ViewPicture | null {
  return inject(key, null)
}
