import { useEffect, useRef, useState } from 'react'

// Palabra del título que se pinta al cargar la página: entra una pistola, la pasa de blanco
// a amarillo y se va. Corre una sola vez (cuando `start` es true) y dura ~2 s.
// Las distancias van en `em` del título para que se vea igual en celular y en monitor.
const GUN = '/img/pistola.webp' // foto del banner oficial de Vehicolor, recortada
const TIP = { x: 0.0805, y: 0.5453 } // punta de la boquilla dentro de la foto
const AIM = (165 * Math.PI) / 180 // hacia dónde apunta la boquilla: izquierda y un poco abajo
const REACH = 1.25 // em de la boquilla a las letras

const HOLD = 300 // ms: deja que se desvanezca la pantalla de carga
const ENTER = 380 // ms: entra
const SWEEP = 1300 // ms: pinta de lado a lado (más alto = más lento)
const LEAVE = 440 // ms: se va
const DRY = 480 // ms: se disipa el rocío y seca el brillo
const LATE = 800 // ms que espera la foto; si no llega, la palabra queda amarilla y ya

// Franja donde las letras pasan de amarillo a blanco: brillo fresco + borde punteado
const GLOSS = 1.5
const EDGE = 1.1

const clamp = (v) => Math.min(1, Math.max(0, v))
const easeOut = (k) => 1 - (1 - k) ** 3
const easeIn = (k) => k * k
const glide = (k) => 0.55 * k + 0.45 * k * k * (3 - 2 * k) // casi pareja, con arranque y frenado suaves
const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1
const YELLOWS = ['255,194,14', '255,206,58', '255,222,120']

function sheet(w, h, dpr) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w * dpr)
  c.height = Math.ceil(h * dpr)
  const g = c.getContext('2d')
  g.scale(dpr, dpr)
  return [c, g]
}

// Borde de la pintura sobre las letras: cubierto a la izquierda, puntitos sueltos a la derecha
function makeEdge(em, h, dpr) {
  const gloss = GLOSS * em
  const edge = EDGE * em
  const [c, g] = sheet(gloss + edge, h, dpr)
  g.fillStyle = 'rgb(255,194,14)'
  g.fillRect(0, 0, gloss + 1, h)
  const wet = g.createLinearGradient(0, 0, gloss, 0)
  wet.addColorStop(0, 'rgba(255,236,170,0)')
  wet.addColorStop(1, 'rgba(255,236,170,.6)')
  g.fillStyle = wet
  g.fillRect(0, 0, gloss, h)
  const soft = g.createLinearGradient(gloss, 0, gloss + edge, 0)
  soft.addColorStop(0, 'rgb(255,220,100)')
  soft.addColorStop(0.45, 'rgba(255,206,58,.6)')
  soft.addColorStop(1, 'rgba(255,206,58,0)')
  g.fillStyle = soft
  g.fillRect(gloss, 0, edge, h)
  for (let i = 0; i < 620; i++) {
    const k = 1 - Math.sqrt(Math.random()) // más tupido junto a lo ya pintado
    g.fillStyle = `rgba(255,${196 + Math.random() * 24},${20 + Math.random() * 50},.9)`
    g.beginPath()
    g.arc(gloss + k * edge, Math.random() * h, em * (0.006 + Math.random() ** 3 * 0.022), 0, 7)
    g.fill()
  }
  return c.toDataURL()
}

// Abanico de la pistola, apuntando a +x. Varias versiones para que vibre como aire a presión
function makeFan(em, dpr) {
  const r = REACH * em * 1.45
  const [c, g] = sheet(r, r, dpr)
  g.translate(0, r / 2)
  const tone = (rgb, a) => {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, r)
    grad.addColorStop(0, `rgba(${rgb},${a})`)
    grad.addColorStop(0.3, `rgba(${rgb},${a * 0.62})`)
    grad.addColorStop(0.72, `rgba(${rgb},${a * 0.24})`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    return grad
  }
  g.fillStyle = tone(YELLOWS[1], 0.075)
  for (let half = 0.4; half > 0.04; half -= 0.045) {
    g.beginPath()
    g.moveTo(0, 0)
    g.arc(0, 0, r, -half, half)
    g.fill()
  }
  g.lineCap = 'round'
  for (let i = 0; i < 150; i++) {
    const a = bell() * 0.4
    const from = Math.random() ** 2 * r * 0.5
    const to = from + r * (0.12 + Math.random() * 0.45)
    g.strokeStyle = tone(YELLOWS[i % 3], 0.16 + Math.random() * 0.34)
    g.lineWidth = em * (0.004 + Math.random() * 0.012)
    g.beginPath()
    g.moveTo(Math.cos(a) * from, Math.sin(a) * from)
    g.lineTo(Math.cos(a) * to, Math.sin(a) * to)
    g.stroke()
  }
  return c
}

function makePuff() {
  const [c, g] = sheet(64, 64, 1)
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, `rgba(${YELLOWS[1]},1)`)
  grad.addColorStop(0.5, `rgba(${YELLOWS[0]},.36)`)
  grad.addColorStop(1, `rgba(${YELLOWS[0]},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return c
}

// Arranca la animación y devuelve la función que la cancela
function paint(word, gun, canvas, onEnd) {
  const em = parseFloat(getComputedStyle(word).fontSize)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const gunW = gun.offsetWidth
  const gunH = gun.offsetHeight
  const ox = -canvas.offsetLeft // el lienzo es más grande que la palabra; esto lo alinea
  const oy = -canvas.offsetTop
  const cw = canvas.offsetWidth
  const ch = canvas.offsetHeight
  canvas.width = cw * dpr
  canvas.height = ch * dpr
  const ctx = canvas.getContext('2d')
  const fans = Array.from({ length: 5 }, () => makeFan(em, dpr))
  const fanSize = REACH * em * 1.45
  const puff = makePuff()

  word.style.setProperty('--coat', `url(${makeEdge(em, word.offsetHeight, dpr)})`)
  word.style.setProperty('--coat-w', `${(GLOSS + EDGE) * em}px`)
  word.style.setProperty('--coat-x', `${-9 * em}px`)
  word.classList.add('is-painting')
  gun.style.transformOrigin = `${TIP.x * 100}% ${TIP.y * 100}%`

  const sweepAt = ENTER * 0.7
  const leaveAt = sweepAt + SWEEP
  const endAt = leaveAt + Math.max(LEAVE, DRY)
  let drops = []
  let mist = []
  let last = null
  let t0 = null
  let prev = 0
  let raf = 0

  const frame = (now) => {
    t0 ??= now
    const t = now - t0
    const dt = Math.min(0.05, (t - prev) / 1000)
    prev = t
    const W = word.offsetWidth
    const H = word.offsetHeight
    const kIn = clamp(t / ENTER)
    const k = clamp((t - sweepAt) / SWEEP)
    const kOut = clamp((t - leaveAt) / LEAVE)
    const kDry = clamp((t - leaveAt) / DRY)
    const spraying = k > 0 && k < 1

    // Punto de las letras que se está pintando, y la pistola a su distancia
    const spot = { x: -0.5 * em + (W + em) * glide(k), y: H * 0.505 }
    const tilt = ((3 - 6 * glide(k) + (spraying ? Math.sin(t / 21) * 0.18 : 0)) * Math.PI) / 180
    const dir = { x: Math.cos(AIM + tilt), y: Math.sin(AIM + tilt) }
    const tip = {
      x: spot.x - dir.x * REACH * em,
      y: spot.y - dir.y * REACH * em - Math.sin(k * Math.PI) * 0.05 * em,
    }
    const away = 1 - easeOut(kIn)
    const gx = tip.x + em * (1.5 * away + 1.9 * easeIn(kOut))
    const gy = tip.y - em * (0.9 * away + 1.1 * easeIn(kOut))
    const turn = tilt + (14 * away + 15 * easeIn(kOut)) * (Math.PI / 180)
    gun.style.opacity = Math.min(1, kIn * 2.2) * (1 - kOut ** 3)
    gun.style.transform = `translate3d(${gx - gunW * TIP.x}px, ${gy - gunH * TIP.y}px, 0) rotate(${turn}rad)`

    // Letras: lo que queda a la izquierda de la franja ya está pintado
    const coat = spot.x - (GLOSS + EDGE * 0.5) * em + (GLOSS + EDGE) * em * easeOut(kDry)
    word.style.setProperty('--coat-x', `${coat}px`)

    // Gotitas que salen de la boquilla y nubecita donde pegan
    if (spraying) {
      const from = last || tip
      const n = Math.round(1500 * dt * (em < 50 ? 0.6 : 1))
      for (let i = 0; i < n; i++) {
        const q = Math.random()
        const a = AIM + tilt + bell() * 0.42
        const v = em * (7 + Math.random() * 6)
        const big = Math.random() < 0.03
        drops.push({
          x: from.x + (tip.x - from.x) * q, y: from.y + (tip.y - from.y) * q,
          vx: Math.cos(a) * v * (big ? 0.6 : 1), vy: Math.sin(a) * v * (big ? 0.6 : 1),
          r: Math.max(0.4, em * (big ? 0.016 + Math.random() * 0.012 : 0.004 + Math.random() ** 3 * 0.012)),
          age: 0, life: big ? 0.3 + Math.random() * 0.2 : 0.1 + Math.random() * 0.16,
          color: YELLOWS[Math.floor(Math.random() * 3)],
        })
      }
      if (Math.random() < dt * 60) {
        mist.push({
          x: spot.x + bell() * 0.35 * em, y: spot.y + bell() * 0.4 * em,
          r: em * (0.2 + Math.random() * 0.16), age: 0, life: 0.28 + Math.random() * 0.2,
        })
      }
    }
    last = tip

    ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr)
    ctx.clearRect(-ox, -oy, cw, ch)
    mist = mist.filter((m) => (m.age += dt) < m.life)
    for (const m of mist) {
      const a = m.age / m.life
      const r = m.r * (1 + a * 1.6)
      ctx.globalAlpha = 0.15 * Math.min(1, a * 6) * (1 - a)
      ctx.drawImage(puff, m.x - 0.5 * em * a - r, m.y - 0.12 * em * a - r, r * 2, r * 2)
    }
    const force = clamp((t - sweepAt) / 70) * clamp((leaveAt - t) / 70)
    if (force > 0) {
      ctx.save()
      ctx.translate(tip.x, tip.y)
      ctx.rotate(AIM + tilt)
      ctx.globalAlpha = force * (0.82 + Math.random() * 0.18)
      ctx.drawImage(fans[Math.floor(t / 28) % fans.length], 0, -fanSize / 2, fanSize, fanSize)
      ctx.restore()
    }
    drops = drops.filter((d) => (d.age += dt) < d.life)
    const drag = Math.exp(-3.2 * dt)
    for (const d of drops) {
      d.vx *= drag
      d.vy = d.vy * drag + em * 5 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      ctx.globalAlpha = 0.9 * (1 - d.age / d.life) ** 0.8
      ctx.fillStyle = `rgb(${d.color})`
      ctx.beginPath()
      ctx.arc(d.x, d.y, d.r, 0, 7)
      ctx.fill()
    }

    if (t >= endAt) onEnd()
    else raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    word.classList.remove('is-painting')
    word.removeAttribute('style')
  }
}

export default function PaintedWord({ start, children }) {
  const wordRef = useRef(null)
  const gunRef = useRef(null)
  const canvasRef = useRef(null)
  // Con "reducir movimiento" la palabra sale amarilla desde el principio
  const [done, setDone] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const word = wordRef.current
    const gun = gunRef.current
    if (!start || done || !gun) return
    let alive = true
    let cancel = () => {}
    const end = () => alive && setDone(true)
    const hold = new Promise((resolve) => setTimeout(resolve, HOLD))
    const late = new Promise((_, reject) => setTimeout(reject, LATE))
    Promise.race([Promise.all([gun.decode(), hold]), late]).then(() => {
      if (!alive) return
      // Si entró directo a otra sección, no tiene caso pintar lo que no se ve
      const { top, bottom } = word.getBoundingClientRect()
      if (bottom < 0 || top > window.innerHeight) end()
      else cancel = paint(word, gun, canvasRef.current, end)
    }, end)
    return () => {
      alive = false
      cancel()
    }
  }, [start, done])

  return (
    <span ref={wordRef} className={`painted${done ? ' is-done' : ''}`}>
      {children}
      {!done && (
        <span aria-hidden="true">
          <canvas ref={canvasRef} className="painted__mist" />
          <img ref={gunRef} className="painted__gun" src={GUN} alt="" width="410" height="618" />
        </span>
      )}
    </span>
  )
}
