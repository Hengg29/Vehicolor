import { useEffect, useRef } from 'react'
import { COLOR_MATCH as C, waLink } from '../data/vehicolor.js'

// Igualación de color: el espectrofotómetro recorre el auto en gris, lee cada franja y le devuelve
// su color. Corre una vez, al llegar a la sección, y se acomoda en la esquina.
// Al arrastrarlo sigue al cursor o al dedo: color a la izquierda, gris a la derecha.
// Velocidad: con STEP más alto va más lento
const ENTER = 500 // ms: entra el aparato
const STEP = 560 // ms por color: lo lee y pasa al siguiente
const HOLD = 210 // ms que se queda quieto leyendo, dentro de STEP
const WIPE = 330 // ms en que la franja recupera su color
const PARK = 850 // ms: se va a la esquina
const FLASH = 560 // ms: destello de cada lectura
const IDLE = 700 // ms sin tocarlo antes de volver a su lugar

// Posiciones en % de la foto
const RIDE = 57
const HOME = { x: 88, y: 29, r: 8 }
const BAND = 100 / C.colors.length
const STRIPES = `linear-gradient(90deg, ${C.colors.map((c, i) => `${c.hex} ${BAND * i}% ${BAND * (i + 1)}%`).join(', ')})`

const center = (i) => BAND * (i + 0.5)
const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
const mix = (a, b, k) => a + (b - a) * k
const easeOut = (k) => 1 - (1 - k) ** 3
const easeInOut = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2)
// Sin decode(): en Safari falla con imágenes lazy
const loaded = (img) => new Promise((ok, fail) => {
  if (img.complete) return img.naturalWidth ? ok() : fail()
  img.addEventListener('load', ok, { once: true })
  img.addEventListener('error', fail, { once: true })
})

function PointVisual({ type }) {
  if (type === 'finishes') {
    return (
      <span className="cm-vis" aria-hidden="true">
        <i style={{ background: 'linear-gradient(90deg,#8e1d18,#e0332b)' }} />
        <i style={{ background: 'linear-gradient(110deg,#6b6f76,#eceef1 40%,#9aa0a8)' }} />
        <i style={{ background: 'linear-gradient(110deg,#f3eae2,#e9c8d9 40%,#cfe3f2)' }} />
      </span>
    )
  }
  if (type === 'mixes') {
    return (
      <span className="cm-vis" aria-hidden="true">
        <span className="cm-key cm-key--y">1K</span>
        <span className="cm-key">2K</span>
      </span>
    )
  }
  return (
    <span className="cm-vis" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    </span>
  )
}

export default function ColorMatch() {
  const matchRef = useRef(null)
  const stageRef = useRef(null)
  const deviceRef = useRef(null)
  const readoutRef = useRef(null)
  const screenRef = useRef(null)
  const chipsRef = useRef(null)

  useEffect(() => {
    const match = matchRef.current
    const stage = stageRef.current
    const chips = [...chipsRef.current.children]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let mode = 'wait' // wait → scan → park → rest; hand mientras lo mueven
    let dev = { x: -9, y: 22, r: -16, o: 0 } // aparato
    let line = 0 // hasta dónde hay color
    let beam = 0 // línea de luz
    let band = -1 // franja leída
    let from = null // de dónde sale al acomodarse
    let aim = null // a dónde lo llevan
    let press = null
    let flashAt = -Infinity
    let t0 = null
    let prev = null
    let frame = 0
    let idle = 0
    let seen = false
    let ready = false

    const draw = (now) => {
      const flash = clamp(1 - (now - flashAt) / FLASH)
      const vars = {
        dx: dev.x, dy: dev.y, dr: dev.r, do: dev.o, x: `${line}%`, flash,
        live: beam, beam: beam * clamp((100 - line) / 6), // la luz se apaga al llegar a la orilla
      }
      for (const k in vars) match.style.setProperty(`--${k}`, vars[k])
      return flash
    }
    const read = (i, now) => {
      if (i === band) return
      band = i
      const { name, hex } = C.colors[i]
      match.style.setProperty('--read', hex)
      match.style.setProperty('--band', `${BAND * i}%`)
      readoutRef.current.textContent = name
      screenRef.current.textContent = name
      chips.forEach((c, k) => c.classList.toggle('on', k === i))
      chips[i].classList.add('read')
      if (!reduce && now - flashAt > 350) flashAt = now
    }
    const rest = (now) => {
      mode = 'rest'
      dev = { ...HOME, o: 1 }
      line = 100
      beam = 0
      band = -1
      screenRef.current.textContent = 'Listo'
      chips.forEach((c) => { c.classList.remove('on'); c.classList.add('read') })
      match.classList.add('is-done')
      draw(now)
    }
    const go = (next) => {
      mode = next
      t0 = null
      if (next === 'park') from = { ...dev, line, beam }
      if (!frame) { prev = null; frame = requestAnimationFrame(tick) }
    }

    function tick(now) {
      t0 ??= now
      const t = now - t0
      const dt = Math.min(0.05, (now - (prev ?? now)) / 1000)
      prev = now
      let busy = true

      if (mode === 'scan') {
        const k = easeOut(clamp(t / ENTER))
        dev = { x: mix(-9, center(0), k), y: mix(22, RIDE, k), r: mix(-16, -3, k), o: clamp(t / 140) }
        beam = clamp((t - ENTER) / 90)
        for (let i = 0; i < chips.length && t >= ENTER + i * STEP; i++) {
          const s = t - ENTER - i * STEP
          if (i > band) read(i, now)
          line = BAND * (i + easeInOut(clamp(s / WIPE)))
          if (i === chips.length - 1) {
            dev.x = center(i)
            if (s > WIPE + 120) go('park')
          } else {
            const hop = easeInOut(clamp((s - HOLD) / (STEP - HOLD)))
            dev.x = mix(center(i), center(i + 1), hop)
            dev.y = RIDE - 3 * Math.sin(hop * Math.PI)
            dev.r = -3 + 6 * Math.sin(hop * Math.PI)
          }
        }
      } else if (mode === 'park') {
        const k = easeInOut(clamp(t / PARK))
        dev = { x: mix(from.x, HOME.x, k), y: mix(from.y, HOME.y, k), r: mix(from.r, HOME.r, k), o: 1 }
        line = mix(from.line, 100, k)
        beam = from.beam * (1 - clamp(k * 1.6))
        if (t >= PARK) {
          rest(now)
          busy = false
        }
      } else if (mode === 'hand') {
        // Lo sigue con un poco de peso y se inclina hacia donde lo jalan
        const gap = aim.x - dev.x
        const ease = 1 - Math.exp(-dt * 13)
        dev.x += gap * ease
        dev.y += (aim.y - dev.y) * ease
        dev.r += (clamp(gap * 0.9, -14, 14) - dev.r) * ease
        line += (dev.x - line) * (1 - Math.exp(-dt * 26))
        beam = Math.min(1, beam + dt * 6)
        read(Math.min(chips.length - 1, Math.floor(dev.x / BAND)), now)
        busy = Math.max(Math.abs(gap), Math.abs(aim.y - dev.y), Math.abs(dev.r), Math.abs(dev.x - line)) > 0.05 || beam < 1
      }

      const flash = mode === 'rest' ? 0 : draw(now)
      frame = busy || flash > 0 ? requestAnimationFrame(tick) : 0
    }

    const take = (e) => {
      clearTimeout(idle)
      const r = stage.getBoundingClientRect()
      const lift = e.pointerType === 'touch' ? 16 : 0 // arriba del dedo, para que no lo tape
      aim = {
        x: clamp(((e.clientX - r.left) / r.width) * 100, 2, 98),
        y: clamp(((e.clientY - r.top) / r.height) * 100 - lift, 43, 68),
      }
      match.classList.remove('is-done')
      if (reduce) {
        mode = 'hand'
        dev = { ...aim, r: 0, o: 1 }
        line = aim.x
        beam = 1
        read(Math.min(chips.length - 1, Math.floor(aim.x / BAND)), 0)
        draw(0)
      } else if (mode !== 'hand') {
        band = -1
        go('hand')
      } else if (!frame) go('hand')
    }
    const onDown = (e) => { press = { x: e.clientX, y: e.clientY } }
    const onMove = (e) => {
      if (mode === 'wait') return
      if (e.pointerType === 'touch') {
        // Con el dedo, solo si lo arrastra de lado: hacia arriba o abajo está bajando la página
        const dx = Math.abs(e.clientX - (press?.x ?? e.clientX))
        if (mode !== 'hand' && (dx < 8 || dx < Math.abs(e.clientY - press.y))) return
      } else if (mode === 'scan' && !e.buttons) return // pasar el cursor no interrumpe la lectura
      take(e)
    }
    const onLeave = () => {
      if (mode !== 'hand') return
      clearTimeout(idle)
      idle = setTimeout(() => (reduce ? rest(0) : go('park')), reduce ? 0 : IDLE)
    }
    const onClick = (e) => {
      if (mode === 'wait') return
      take(e)
      if (e.pointerType === 'touch') onLeave()
    }

    const begin = () => {
      if (!seen || !ready || mode !== 'wait') return
      io.disconnect()
      go('scan')
    }
    const io = new IntersectionObserver(([e]) => {
      seen = e.intersectionRatio >= 0.45
      begin()
    }, { threshold: [0, 0.46] })
    if (reduce) rest(0)
    else {
      draw(0)
      io.observe(stage)
      Promise.all([loaded(stage.querySelector('img')), loaded(deviceRef.current)]).then(() => {
        ready = true
        begin()
      }, () => {
        // Sin la foto del aparato no hay escaneo: el auto queda a color y ya
        match.classList.add('no-device')
        rest(0)
      })
    }

    const events = { pointerdown: onDown, pointermove: onMove, pointerleave: onLeave, click: onClick }
    for (const k in events) stage.addEventListener(k, events[k])
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(idle)
      io.disconnect()
      for (const k in events) stage.removeEventListener(k, events[k])
    }
  }, [])

  return (
    <section id="color" className="cm">
      <div className="cm-grid">
        <figure ref={matchRef} className="cm-match">
          <div className="cm-frame">
            <span className="cm-br cm-br--tl" aria-hidden="true" />
            <span className="cm-br cm-br--tr" aria-hidden="true" />
            <span className="cm-br cm-br--bl" aria-hidden="true" />
            <span className="cm-br cm-br--br" aria-hidden="true" />
            <div ref={stageRef} className="cm-stage">
              <img src={C.image.src} alt={C.image.alt} width={C.image.width} height={C.image.height} loading="lazy" draggable="false" />
              <img className="cm-gray" src={C.image.src} alt="" aria-hidden="true" width={C.image.width} height={C.image.height} loading="lazy" draggable="false" />
              <div className="cm-band" aria-hidden="true" />
              <div className="cm-scan" aria-hidden="true" />
              <div className="cm-readout" aria-hidden="true">LECTURA <b ref={readoutRef} /></div>
              <div className="cm-tape" aria-hidden="true"><b>●</b> {C.tape}</div>
            </div>
            <div className="cm-layer" aria-hidden="true">
              <div className="cm-probe">
                <span className="cm-glow" />
                <span className="cm-ring" />
                <div className="cm-device">
                  <img ref={deviceRef} src={C.device} alt="" width="250" height="503" loading="lazy" draggable="false" />
                  <span className="cm-led" />
                  <span className="cm-screen" style={{ '--stripes': STRIPES }}><i /><b ref={screenRef} /></span>
                </div>
              </div>
            </div>
          </div>
          <div ref={chipsRef} className="cm-chips" aria-hidden="true">
            {C.colors.map((c) => (
              <div key={c.name} className="cm-chip" style={{ '--c': c.hex }}><i /><span>{c.name}</span></div>
            ))}
          </div>
          <figcaption className="cm-hint">{C.hint}</figcaption>
        </figure>

        <div className="cm-copy">
          <p className="cm-eyebrow">{C.eyebrow}</p>
          <h2 className="cm-title">{C.title} <em>{C.titleMark}</em></h2>
          <p className="cm-lead">{C.lead.before}<strong>{C.lead.strong}</strong>{C.lead.after}</p>

          <ul className="cm-list">
            {C.points.map((p) => (
              <li key={p.text}><PointVisual type={p.visual} />{p.text}</li>
            ))}
          </ul>

          <a className="cm-cta" href={waLink(C.waText)} target="_blank" rel="noreferrer">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5.2A8.5 8.5 0 1 1 21 11.5z" />
            </svg>
            <span>{C.cta}</span>
          </a>
          <span className="cm-note">{C.note}</span>
        </div>
      </div>
    </section>
  )
}
