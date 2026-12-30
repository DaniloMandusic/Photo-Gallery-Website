import { useEffect, useRef, useState } from 'react'
import { firstPhoto, type Album, type AlbumVideo, type PhotoVariant } from './albums'

function PhotoImage({ variant, alt, eager = false, viewer = false, thumbnail = false }: {
  variant: PhotoVariant; alt: string; eager?: boolean; viewer?: boolean; thumbnail?: boolean
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading')
  return (
    <span className={`photo-image ${viewer ? 'viewer-image' : ''}`} data-status={status}>
      {status === 'failed' ? (
        <span className="image-message" role="status">{thumbnail ? 'Failed' : 'Photo unavailable'}<span>{alt}</span></span>
      ) : (
        <>
          {status === 'loading' && <span className="image-message">{thumbnail ? 'Loading' : 'Loading photo…'}</span>}
          <img src={variant.src} alt={alt} width={variant.width} height={variant.height}
            loading={eager ? 'eager' : 'lazy'} decoding="async"
            onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')} />
        </>
      )}
    </span>
  )
}

function providerName(video: AlbumVideo) {
  return video.provider === 'youtube' ? 'YouTube' : 'Vimeo'
}

function VideoPlayer({ video, title }: { video: AlbumVideo; title: string }) {
  const youtube = video.provider === 'youtube'
  const id = encodeURIComponent(video.video_id)
  const src = youtube
    ? `https://www.youtube-nocookie.com/embed/${id}`
    : `https://player.vimeo.com/video/${id}?transparent=0`
  const href = youtube ? `https://www.youtube.com/watch?v=${id}` : `https://vimeo.com/${id}`
  return <div className="viewer-video">
    <iframe title={`${title} — ${providerName(video)} video`} src={src} allowFullScreen />
    <a href={href} target="_blank" rel="noopener noreferrer">Open on {providerName(video)} ↗</a>
  </div>
}

function AlbumViewer({ album, onClose }: { album: Album; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const thumbnailRef = useRef<HTMLDivElement>(null)
  const focusSelectedThumbnail = useRef(false)
  const items = album.items
  const selected = items[index]

  useEffect(() => {
    const selected = thumbnailRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (focusSelectedThumbnail.current) {
      selected?.focus({ preventScroll: true })
      focusSelectedThumbnail.current = false
    }
  }, [index])

  useEffect(() => {
    const dialog = dialogRef.current!
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const scrollY = window.scrollY
    const oldStyles = {
      position: document.body.style.position, top: document.body.style.top,
      width: document.body.style.width, overflow: document.body.style.overflow,
    }
    // A fixed body also prevents background scrolling in mobile browsers.
    Object.assign(document.body.style, { position: 'fixed', top: `-${scrollY}px`, width: '100%', overflow: 'hidden' })
    dialog.showModal()
    closeRef.current?.focus()
    return () => {
      dialog.close()
      Object.assign(document.body.style, oldStyles)
      window.scrollTo(0, scrollY)
      trigger?.focus({ preventScroll: true })
    }
  }, [])

  function navigate(direction: number) {
    focusSelectedThumbnail.current = thumbnailRef.current?.contains(document.activeElement) ?? false
    setIndex((current) => (current + direction + items.length) % items.length)
  }

  return (
    <dialog ref={dialogRef} className="viewer" aria-label={`${album.title} album viewer`}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          navigate(event.key === 'ArrowLeft' ? -1 : 1)
        }
        // Cycle through controls at both ends of the modal's tab order.
        if (event.key === 'Tab') {
          const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), iframe, a[href]')
          const first = controls[0]
          const last = controls[controls.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault(); last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); first.focus()
          }
        }
      }}>
      <div className="viewer-topbar">
        <span>{album.title}</span>
        <button ref={closeRef} onClick={onClose} aria-label="Close album viewer">Close <span aria-hidden="true">×</span></button>
      </div>
      <div className="viewer-content">
        {selected.type === 'photo'
          ? <PhotoImage key={selected.id} variant={selected.viewer} alt={selected.alt} eager viewer />
          : <VideoPlayer key={selected.id} video={selected} title={`${album.title}, item ${index + 1}`} />}
        <div ref={thumbnailRef} className="viewer-thumbnails" role="group" aria-label="Album items">
          {items.map((item, itemIndex) => (
            <button key={item.id} className="thumbnail-button"
              aria-label={`View item ${itemIndex + 1} of ${items.length}: ${item.type === 'photo' ? item.alt : providerName(item) + ' video'}`}
              aria-current={itemIndex === index ? 'true' : undefined}
              onClick={() => setIndex(itemIndex)}>
              {item.type === 'photo'
                ? <PhotoImage variant={item.thumbnail} alt={item.alt} eager={itemIndex < 5} thumbnail />
                : <span className="video-tile"><span aria-hidden="true">▶</span>{providerName(item)}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="viewer-toolbar">
        <button onClick={() => navigate(-1)} disabled={items.length < 2} aria-label="Previous item">Previous</button>
        <p role="status" aria-atomic="true"><span>{index + 1} / {items.length}</span><span className="viewer-caption">{selected.type === 'photo' ? selected.alt : providerName(selected) + ' video'}</span></p>
        <button onClick={() => navigate(1)} disabled={items.length < 2} aria-label="Next item">Next</button>
      </div>
    </dialog>
  )
}

export default function App() {
  const [albums, setAlbums] = useState<Album[]>([])
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function loadAlbums() {
      try {
        const response = await fetch('/api/albums', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Gallery request failed')
        const data: Album[] = await response.json()
        if (!controller.signal.aborted) {
          setAlbums(data)
          setStatus('loaded')
        }
      } catch {
        if (!controller.signal.aborted) setStatus('failed')
      }
    }
    void loadAlbums()
    return () => controller.abort()
  }, [attempt])
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null)
  const visibleAlbums = albums.flatMap(album => {
    const cover = firstPhoto(album)
    return cover ? [{ ...album, cover }] : []
  })
  const activeAlbum = visibleAlbums.find((album) => album.id === activeAlbumId)
  return (
    <>
      <header className="site-header">
        <h1>Mihajlo Mandušić</h1>
        <nav className="contact-links" aria-label="Contact">
          <a href="https://www.instagram.com/mihajlo.mandusic/" aria-label="Instagram" title="Instagram">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          </a>
          <a href="mailto:mixoidm@gmail.com" aria-label="Email Mihajlo Mandušić" title="Email Mihajlo Mandušić">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <path d="m3 6 9 7 9-7" />
            </svg>
          </a>
        </nav>
      </header>
      <main id="gallery">
        {status === 'loading' ? (
          <div className="empty-gallery" role="status">Loading albums…</div>
        ) : status === 'failed' ? (
          <div className="empty-gallery">
            <p role="alert">Could not load albums. Please try again.</p>
            <button onClick={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>Retry</button>
          </div>
        ) : visibleAlbums.length === 0 ? (
          <div className="empty-gallery"><h2>No albums yet</h2><p>New photo series will appear here.</p></div>
        ) : (
          <ul className="gallery" aria-label="Photo albums">
            {visibleAlbums.map((album, index) => (
              <li key={album.id}>
                <button className="photo-button" aria-label={`Open album: ${album.title}`} aria-haspopup="dialog"
                  onClick={(event) => { event.currentTarget.focus(); setActiveAlbumId(album.id) }}>
                  <PhotoImage key={album.cover.preview.src} variant={album.cover.preview} alt={album.cover.alt} eager={index < 3} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      <footer className="site-footer">© Mihajlo Mandušić 2027</footer>
      {activeAlbum && <AlbumViewer key={activeAlbum.id} album={activeAlbum} onClose={() => setActiveAlbumId(null)} />}
    </>
  )
}
