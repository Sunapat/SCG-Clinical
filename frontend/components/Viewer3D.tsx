import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Box, Camera, Grid, Layers, Maximize2, Minimize2, RotateCcw } from 'lucide-react'
import type { CuttingPlane, SliceMetrics } from '../types'
import { computePlaneSliceRaw, normalizeVec3 } from '../lib/geometry'
import { fitCameraDistance } from '../lib/cameraFit'
import { useLanguage } from '../context/LanguageContext'

export interface Viewer3DHandle {
  captureSnapshot: () => string | null
  resetCamera: () => void
}

interface Viewer3DProps {
  geometry: THREE.BufferGeometry
  asPoints: boolean
  planes?: CuttingPlane[]
  linearScaleCmPerUnit?: number
  onSlicesComputed?: (slices: SliceMetrics[]) => void
}

type CameraPreset = 'front' | 'side' | 'back' | 'top'

const Viewer3D = forwardRef<Viewer3DHandle, Viewer3DProps>(function Viewer3D(
  { geometry, asPoints, planes = [], linearScaleCmPerUnit = 1, onSlicesComputed },
  ref,
) {
  const { t } = useLanguage()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const overlayGroupRef = useRef<THREE.Group | null>(null)
  const meshRef = useRef<THREE.Mesh | THREE.Points | null>(null)
  const centerRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const radiusRef = useRef<number>(40)
  const fitRadiusRef = useRef<number>(40)

  const [wireframe, setWireframe] = useState(false)
  const [showPlanes, setShowPlanes] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [contextLost, setContextLost] = useState(false)

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false)
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isFullscreen])

  const toggleFullscreen = async () => {
    const wrap = wrapperRef.current
    if (!wrap) return
    if (document.fullscreenElement === wrap) {
      await document.exitFullscreen().catch(() => setIsFullscreen(false))
      return
    }
    if (isFullscreen) {
      setIsFullscreen(false)
      return
    }
    if (typeof wrap.requestFullscreen === 'function') {
      try {
        await wrap.requestFullscreen()
        return
      } catch {
        // Fallback to CSS fullscreen on browsers/iPad Safari that restrict element fullscreen
      }
    }
    setIsFullscreen(true)
  }

  const slices = useMemo<SliceMetrics[]>(() => {
    if (asPoints || planes.length === 0) return []
    const posAttr = geometry.attributes.position
    if (!posAttr) return []
    const pos = posAttr.array as Float32Array
    const idx = geometry.index ? (geometry.index.array as Uint32Array | Uint16Array) : null
    return planes.map((p, i) => computePlaneSliceRaw(pos, idx, p, linearScaleCmPerUnit, i))
  }, [geometry, asPoints, planes, linearScaleCmPerUnit])

  const onSlicesRef = useRef(onSlicesComputed)
  onSlicesRef.current = onSlicesComputed

  useEffect(() => {
    onSlicesRef.current?.(slices)
  }, [slices])

  const applyCameraPreset = (preset: CameraPreset) => {
    const cam = cameraRef.current
    const controls = controlsRef.current
    if (!cam || !controls) return
    const d = fitCameraDistance(fitRadiusRef.current, cam.fov, cam.aspect)
    controls.target.set(0, 0, 0)
    if (preset === 'front') cam.position.set(0, 0, d)
    else if (preset === 'back') cam.position.set(0, 0, -d)
    else if (preset === 'side') cam.position.set(d, 0, 0)
    else if (preset === 'top') cam.position.set(0, d, 0.01)
    cam.lookAt(0, 0, 0)
    controls.update()
  }

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => {
      const renderer = rendererRef.current
      const scene = sceneRef.current
      const camera = cameraRef.current
      if (!renderer || !scene || !camera) return null
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    },
    resetCamera: () => applyCameraPreset('front'),
  }))

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    setContextLost(false)

    const width = Math.max(el.clientWidth, 300)
    const height = Math.max(el.clientHeight, 340)

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      setContextLost(true)
    }
    const handleContextRestored = () => {
      setContextLost(false)
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false)
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0b1220)
    sceneRef.current = scene

    scene.add(new THREE.HemisphereLight(0xe2ecfd, 0x1e293b, 1.25))
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.25)
    keyLight.position.set(1.8, 2.8, 3.2)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x89b6f9, 0.75)
    rimLight.position.set(-2.2, -1.0, -2.6)
    scene.add(rimLight)

    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const radius = Math.max(size.x, size.y, size.z, 1)
    centerRef.current = center
    radiusRef.current = radius
    fitRadiusRef.current = Math.max(size.length() / 2, 0.01)

    const hasColor = !!geometry.attributes.color
    const mainMaterial = asPoints
      ? new THREE.PointsMaterial({ size: radius / 220, vertexColors: hasColor, color: hasColor ? 0xffffff : 0x89b6f9 })
      : new THREE.MeshStandardMaterial({
          color: hasColor ? 0xffffff : 0xe0bca3,
          roughness: 0.52,
          metalness: 0.06,
          vertexColors: hasColor,
          side: THREE.DoubleSide,
          wireframe,
        })

    const meshObj = asPoints
      ? new THREE.Points(geometry, mainMaterial)
      : new THREE.Mesh(geometry, mainMaterial)
    meshObj.position.copy(center).negate()
    scene.add(meshObj)
    meshRef.current = meshObj

    const grid = new THREE.GridHelper(radius * 2.2, 16, 0x334155, 0x1e293b)
    grid.position.y = -size.y / 2
    grid.visible = showGrid
    grid.name = 'reference-grid'
    scene.add(grid)

    const overlayGroup = new THREE.Group()
    overlayGroup.position.copy(center).negate()
    scene.add(overlayGroup)
    overlayGroupRef.current = overlayGroup

    const camera = new THREE.PerspectiveCamera(42, width / height, Math.max(radius / 200, 0.01), radius * 100)
    camera.position.set(0, 0, fitCameraDistance(fitRadiusRef.current, camera.fov, camera.aspect))
    cameraRef.current = camera

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controlsRef.current = controls

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 100)
        const h = Math.max(Math.floor(entry.contentRect.height), 100)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
    })
    resizeObserver.observe(el)

    let animId = 0
    const animate = () => {
      animId = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(animId)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost)
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored)
      controls.dispose()
      mainMaterial.dispose()
      grid.geometry.dispose()
      if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose())
      else grid.material.dispose()
      disposeGroup(overlayGroup)
      renderer.dispose()
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement)
      }
      rendererRef.current = null
      sceneRef.current = null
      cameraRef.current = null
      controlsRef.current = null
      overlayGroupRef.current = null
      meshRef.current = null
    }
  }, [geometry, asPoints])

  useEffect(() => {
    const obj = meshRef.current
    if (obj && obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      obj.material.wireframe = wireframe
    }
  }, [wireframe])

  useEffect(() => {
    const grid = sceneRef.current?.getObjectByName('reference-grid')
    if (grid) grid.visible = showGrid
  }, [showGrid])

  useEffect(() => {
    const group = overlayGroupRef.current
    if (!group) return
    disposeGroup(group)
    group.visible = showPlanes

    if (!showPlanes || planes.length === 0) return

    const radius = radiusRef.current
    const planeColors = [0x89b6f9, 0x34d399]
    const ringColors = [0xe2ecfd, 0x6ee7b7]

    planes.forEach((plane, idx) => {
      const n = normalizeVec3(plane.normal)
      const normalVec = new THREE.Vector3(n[0], n[1], n[2])
      const planeSize = radius * 0.72

      const pGeo = new THREE.PlaneGeometry(planeSize, planeSize)
      const pMat = new THREE.MeshBasicMaterial({
        color: planeColors[idx % planeColors.length],
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const pMesh = new THREE.Mesh(pGeo, pMat)
      pMesh.position.set(plane.centroid[0], plane.centroid[1], plane.centroid[2])
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalVec)
      pMesh.quaternion.copy(quat)
      group.add(pMesh)

      const borderGeo = new THREE.EdgesGeometry(pGeo)
      const borderMat = new THREE.LineBasicMaterial({
        color: planeColors[idx % planeColors.length],
        transparent: true,
        opacity: 0.9,
      })
      const border = new THREE.LineSegments(borderGeo, borderMat)
      border.position.copy(pMesh.position)
      border.quaternion.copy(quat)
      group.add(border)

      const slice = slices[idx]
      if (slice && slice.segmentPositions.length > 0) {
        const lineGeo = new THREE.BufferGeometry()
        lineGeo.setAttribute('position', new THREE.BufferAttribute(slice.segmentPositions, 3))
        const lineMat = new THREE.LineBasicMaterial({
          color: ringColors[idx % ringColors.length],
          linewidth: 2,
        })
        const ring = new THREE.LineSegments(lineGeo, lineMat)
        group.add(ring)
      }
    })
  }, [planes, slices, showPlanes])

  return (
    <div ref={wrapperRef} className={`viewer-wrapper ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <div className="viewer-stage">
        <div className="viewer-hud">
          <div className="viewer-btn-group">
            <button type="button" className="viewer-btn" onClick={() => applyCameraPreset('front')}>
              {t.viewer.front}
            </button>
            <button type="button" className="viewer-btn" onClick={() => applyCameraPreset('side')}>
              {t.viewer.side}
            </button>
            <button type="button" className="viewer-btn" onClick={() => applyCameraPreset('back')}>
              {t.viewer.back}
            </button>
            <button type="button" className="viewer-btn" onClick={() => applyCameraPreset('top')}>
              {t.viewer.top}
            </button>
            <button type="button" className="viewer-btn" onClick={() => applyCameraPreset('front')} title={t.viewer.resetCam} aria-label={t.viewer.resetCam}>
              <RotateCcw size={13} />
            </button>
          </div>
          <div className="viewer-btn-group">
            {!asPoints && (
              <button
                type="button"
                className={`viewer-btn ${wireframe ? 'active' : ''}`}
                onClick={() => setWireframe((v) => !v)}
                aria-pressed={wireframe} title={t.viewer.wireframe}
              >
                <Box size={13} />
                <span>{t.viewer.wireframe}</span>
              </button>
            )}
            <button
              type="button"
              className={`viewer-btn ${showPlanes ? 'active' : ''}`}
              onClick={() => setShowPlanes((v) => !v)}
              aria-pressed={showPlanes} title={t.viewer.planes}
            >
              <Layers size={13} />
              <span>{t.viewer.planes}</span>
            </button>
            <button
              type="button"
              className={`viewer-btn ${showGrid ? 'active' : ''}`}
              onClick={() => setShowGrid((v) => !v)}
              aria-pressed={showGrid} title={t.viewer.grid}
            >
              <Grid size={13} />
            </button>
            <button
              type="button"
              className={`viewer-btn ${isFullscreen ? 'active' : ''}`}
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? t.viewer.exitFullscreen : t.viewer.fullscreen}
              aria-label={isFullscreen ? t.viewer.exitFullscreen : t.viewer.fullscreen}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>

        <div ref={containerRef} className="viewer-canvas-box">
          {contextLost && (
            <div className="viewer-overlay-msg">
              <Camera size={20} />
              <span>{t.viewer.contextLost}</span>
            </div>
          )}
        </div>
      </div>
      <div className="viewer-hint">{t.viewer.hint}</div>
    </div>
  )
})

function disposeGroup(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0]
    group.remove(child)
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose()
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose())
      else child.material.dispose()
    }
  }
}

export default Viewer3D
