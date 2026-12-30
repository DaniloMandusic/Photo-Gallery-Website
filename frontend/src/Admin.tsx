import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { firstPhoto, itemCounts, type Album } from './albums'
import './admin.css'
import { api, ApiError } from './adminApi'

type Selection =
  | { type: 'photo'; file: File; url: string; id: string }
  | { type: 'video'; url: string; id: string }

function videoProvider(url: string) {
  const [base, query, extra] = url.split('?')
  if (extra !== undefined) return
  const parts = query ? query.split('&') : []
  const ids = parts.filter(part => /^v=[\w-]{11}$/.test(part))
  if (parts.some(part => !ids.includes(part) && !/^(si|t|feature|share)=[\w.%-]+$/.test(part))) return
  if (/^https:\/\/(?:(?:www|m)\.)?youtube\.com\/watch$/i.test(base) && ids.length === 1) return 'YouTube'
  if (ids.length) return
  if (/^https:\/\/(?:www\.)?vimeo\.com\/[1-9]\d{0,11}\/?$/i.test(base)) return 'Vimeo'
  if (/^https:\/\/youtu\.be\/[\w-]{11}$/i.test(base)) return 'YouTube'
}

function moved<T>(items: T[], from: number, to: number): T[] {
  const result = [...items]
  const [item] = result.splice(from, 1)
  result.splice(to, 0, item)
  return result
}

function Cover({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  return <div className="admin-cover">{failed ? <span>Preview unavailable</span> :
    <img src={src} alt={alt} onError={() => setFailed(true)} />}</div>
}

function AlbumCover({ album }: { album: Album }) {
  const photo = firstPhoto(album)
  return photo ? <Cover src={photo.thumbnail.src} alt="" /> : <div className="admin-cover">No cover</div>
}

function CreateAlbum({ onCreated, onCancel }: { onCreated: () => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState('')
  const [items, setItems] = useState<Selection[]>([])
  const [link, setLink] = useState('')
  const cover = items.find(item => item.type === 'photo')
  const videoCount = items.filter(item => item.type === 'video').length
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const requestId = useRef(crypto.randomUUID())
  const urls = useRef<string[]>([])
  const submitting = useRef(false)
  const titleInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    titleInput.current?.focus()
    return () => urls.current.forEach(URL.revokeObjectURL)
  }, [])

  function select(files: FileList | null) {
    if (!files) return
    const chosen = Array.from(files)
    if (!chosen.length || chosen.length > 30 || chosen.some(file => file.size > 20 * 1024 * 1024) || chosen.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) {
      setError('Choose 1–30 JPEG photos, at most 20 MiB each and 100 MiB total.')
      return
    }
    urls.current.forEach(URL.revokeObjectURL)
    const selection = chosen.map(file => ({ type: 'photo' as const, file, url: URL.createObjectURL(file), id: crypto.randomUUID() }))
    urls.current = selection.map(photo => photo.url)
    setItems([...items.filter(item => item.type === 'video'), ...selection])
    setError('')
  }

  function addVideo() {
    const url = link.trim()
    if (!videoProvider(url) || url.length > 512) {
      setError('Paste a public HTTPS YouTube watch, youtu.be or Vimeo video link without a playlist.')
      return
    }
    if (videoCount >= 20) {
      setError('Add at most 20 videos per album.')
      return
    }
    setItems([...items, { type: 'video', url, id: crypto.randomUUID() }])
    setLink('')
    setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting.current) return
    if (link.trim()) { setError('Add the video link or clear it before creating the album.'); return }
    if (!title.trim() || !cover) { setError('Enter a title and choose at least one JPEG photo.'); return }
    submitting.current = true
    setPending(true)
    setError('')
    const form = new FormData()
    form.append('title', title.trim())
    form.append('request_id', requestId.current)
    let index = 0
    const order = items.map(item => {
      if (item.type === 'video') return { type: item.type, url: item.url }
      form.append('photos', item.file)
      return { type: item.type, index: index++ }
    })
    form.append('items', JSON.stringify(order))
    try {
      await api('/api/admin/albums', { method: 'POST', body: form })
    } catch (failure) {
      const knownRejection = failure instanceof ApiError && failure.status >= 400 && failure.status < 500
      const needsLogin = failure instanceof ApiError && failure.status === 401
      setUncertain(previous => needsLogin ? previous : !knownRejection)
      if (knownRejection && !needsLogin) requestId.current = crypto.randomUUID()
      setError(knownRejection ? (failure as Error).message : 'The result could not be confirmed. Keep this page open and retry the same creation to check or finish it without creating a duplicate.')
      submitting.current = false
      setPending(false)
      return
    }
    await onCreated()
  }

  return <section aria-labelledby="create-title" className="admin-panel">
    <h2 id="create-title">Add album</h2>
    <p>The first photo is the cover. The viewer opens at the first item, even if it’s a video. After creation, changes require deleting and recreating the album.</p>
    <form onSubmit={submit} aria-busy={pending}>
      <fieldset disabled={pending || uncertain}>
        <label htmlFor="album-title">Album title</label>
        <input ref={titleInput} id="album-title" required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} />
        <label htmlFor="album-photos">{cover ? 'Replace photos (keeps videos and adds new photos after them)' : 'Choose photos'}</label>
        <p id="upload-limits">JPEG only. 1–30 photos, up to 20 MiB each, 100 MiB total, and 40 million pixels per photo.</p>
        <input id="album-photos" type="file" accept="image/jpeg,.jpg,.jpeg" multiple aria-describedby="upload-limits" onChange={event => { select(event.target.files); event.target.value = '' }} />
        <label htmlFor="video-link">YouTube or Vimeo link (optional)</label>
        <p>Up to 20 public videos. Use a single video link, such as https://vimeo.com/123456789.</p>
        <div className="admin-actions video-entry">
          <input id="video-link" inputMode="url" maxLength={512} placeholder="https://" value={link}
            onChange={event => setLink(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addVideo() } }} />
          <button type="button" onClick={addVideo}>Add video</button>
        </div>
        <ol className="admin-list">
          {items.map((item, index) => <li key={item.id} className="admin-row">
            {item.type === 'photo' ? <Cover src={item.url} alt="" /> :
              <div className="admin-cover">▶ {videoProvider(item.url)}</div>}
            <div className="admin-details">
              <strong>{index + 1}. {item.type === 'photo' ? item.file.name : item.url}</strong>
              <p>{[item === cover && 'Cover', index === 0 && 'Opens first'].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="admin-actions">
              <button type="button" disabled={index === 0} aria-label={`Move item ${index + 1} earlier`} onClick={() => setItems(moved(items, index, index - 1))}>Move earlier</button>
              <button type="button" disabled={index === items.length - 1} aria-label={`Move item ${index + 1} later`} onClick={() => setItems(moved(items, index, index + 1))}>Move later</button>
              {item.type === 'video' && <button type="button" aria-label={`Remove video ${index + 1}`}
                onClick={() => { setItems(items.filter(entry => entry !== item)); setError('') }}>Remove</button>}
            </div>
          </li>)}
        </ol>
      </fieldset>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <p role="status">{pending ? 'Uploading and preparing photos… Keep this page open.' : uncertain ? 'The selection is locked until the result is confirmed.' : ''}</p>
      <div className="admin-actions">
        <button disabled={pending} type="submit">{pending ? 'Creating…' : uncertain ? 'Retry same creation' : 'Create album'}</button>
        <button disabled={pending || uncertain} type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  </section>
}

function DeleteConfirmation({ album, onCancel, onConfirm }: { album: Album; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="admin-confirm" aria-labelledby="delete-title" onCancel={event => { event.preventDefault(); onCancel() }}>
    <h2 id="delete-title">Delete “{album.title}”?</h2>
    <p>This permanently removes the album and its {itemCounts(album)} from the gallery. Original files and videos on provider sites are kept.</p>
    <div className="admin-actions"><button autoFocus onClick={onCancel}>Cancel</button><button onClick={onConfirm}>Delete album</button></div>
  </dialog>
}

export default function Admin({ active, onLogout, loggingOut }: { active: boolean; onLogout: () => void; loggingOut: boolean }) {
  const [albums, setAlbums] = useState<Album[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)
  const [pending, setPending] = useState(false)
  const [deleting, setDeleting] = useState<Album | null>(null)
  const [cleanup, setCleanup] = useState<string | null>(null)
  const mutation = useRef(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    api('/api/albums', { signal: controller.signal }).then(setAlbums).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  async function refresh() {
    setLoading(true)
    setError('')
    try { setAlbums(await api('/api/albums')) }
    catch { setAlbums(null); setError('Could not load the saved album list. Check the backend and retry.') }
    finally { setLoading(false) }
  }

  async function mutate(action: () => Promise<{ message?: string; cleanup_pending?: number }>, albumId?: string) {
    if (mutation.current) return
    mutation.current = true
    setPending(true)
    setError('')
    setNotice('')
    try {
      const result = await action()
      setNotice(result.message ?? 'Album order saved.')
      if (albumId) setCleanup(result.cleanup_pending ? albumId : null)
    } catch (failure) {
      setNotice(failure instanceof Error ? `${failure.message} Reloaded the saved list; check the result before retrying.` : 'Could not confirm the change.')
      if (albumId) setCleanup(albumId)
    }
    await refresh()
    setPending(false)
    mutation.current = false
  }

  function move(index: number, direction: number) {
    if (!albums) return
    const ids = moved(albums, index, index + direction).map(album => album.id)
    void mutate(() => api('/api/admin/albums/order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, previous: albums.map(album => album.id) }) }))
  }

  function cancelDelete() {
    setDeleting(null)
    requestAnimationFrame(() => deleteButton.current?.focus())
  }

  function closeForm() { setAdding(false); requestAnimationFrame(() => addButton.current?.focus()) }
  const disabled = pending || loading || albums === null || cleanup !== null
  return <main className="admin">
    <header className="admin-header"><div><h1>Albums</h1><p>Local gallery management</p></div><div className="admin-actions"><a href="/">View gallery</a><button disabled={pending || loggingOut} onClick={onLogout}>{loggingOut ? 'Logging out...' : 'Logout'}</button></div></header>
    <p>Create a complete album, move it in the gallery, or delete it. Albums are visible as soon as creation finishes.</p>
    <button ref={addButton} disabled={disabled || adding} onClick={() => { setAdding(true); setNotice('') }}>Add album</button>
    <p role="status">{pending ? 'Saving…' : notice}</p>
    {cleanup && <button disabled={pending || loading} onClick={() => void mutate(() => api(`/api/admin/albums/${encodeURIComponent(cleanup)}`, { method: 'DELETE' }), cleanup)}>Retry deletion / file cleanup</button>}
    {adding && <CreateAlbum onCancel={closeForm} onCreated={async () => { setNotice('Album created and added to the gallery.'); await refresh(); closeForm() }} />}
    {loading && <p role="status">Loading albums…</p>}
    {error && <div role="alert" className="admin-error"><p>{error}</p><button disabled={loading || pending} onClick={() => void refresh()}>Retry album list</button></div>}
    {!adding && albums && !loading && <section aria-label="Saved albums">
      {!albums.length && <p>No albums yet. Add an album to start your gallery.</p>}
      <ol className="admin-list">{albums.map((album, index) => <li key={album.id} className="admin-row">
        <AlbumCover album={album} />
        <div className="admin-details"><h2>{album.title}</h2><p>{itemCounts(album)}</p></div>
        <div className="admin-actions">
          <button disabled={disabled || index === 0} aria-label={`Move ${album.title} up`} onClick={() => move(index, -1)}>Move up</button>
          <button disabled={disabled || index === albums.length - 1} aria-label={`Move ${album.title} down`} onClick={() => move(index, 1)}>Move down</button>
          <button disabled={disabled} aria-label={`Delete ${album.title}`} onClick={event => { deleteButton.current = event.currentTarget; setDeleting(album) }}>Delete</button>
        </div>
      </li>)}</ol>
    </section>}
    {deleting && active && <DeleteConfirmation album={deleting} onCancel={cancelDelete} onConfirm={() => {
      const id = deleting.id
      setDeleting(null)
      void mutate(() => api(`/api/admin/albums/${encodeURIComponent(id)}`, { method: 'DELETE' }), id).then(() => addButton.current?.focus())
    }} />}
  </main>
}
