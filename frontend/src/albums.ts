export type PhotoVariant = {
  src: string
  width: number
  height: number
}

export type AlbumPhoto = {
  type: 'photo'
  id: string
  alt: string
  thumbnail: PhotoVariant
  preview: PhotoVariant
  viewer: PhotoVariant
}

export type AlbumVideo = {
  type: 'video'
  id: string
  provider: 'youtube' | 'vimeo'
  video_id: string
}

export type Album = {
  id: string
  title: string
  items: (AlbumPhoto | AlbumVideo)[]
}

export function firstPhoto(album: Album) {
  return album.items.find(item => item.type === 'photo')
}

export function itemCounts(album: Album) {
  const photos = album.items.filter(item => item.type === 'photo').length
  const videos = album.items.length - photos
  const count = `${photos} photo${photos === 1 ? '' : 's'}`
  return videos ? `${count} and ${videos} video${videos === 1 ? '' : 's'}` : count
}
