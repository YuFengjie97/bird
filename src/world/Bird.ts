import { abs, attribute, computeSkinning, cross, distance, dot, float, Fn, fwidth, instancedArray, instanceIndex, mat3, max, min, mix, mx_noise_float, mx_noise_vec3, normalLocal, normalView, objectWorldMatrix, positionLocal, pow, select, sin, smoothstep, step, time, transformedNormalView, uniform, uv, varying, vec3, vec4 } from "three/tsl"
import * as THREE from "three/webgpu"

import {renderer, scene} from '@/world/scene'
import { GLTFLoader } from "three/examples/jsm/Addons.js"
import { emitter } from "@/utils/emitter"
import { gui } from "@/utils/guiPane"


export default async function Bird(){
  const loader = new GLTFLoader()
  const gltf = await loader.loadAsync(import.meta.env.BASE_URL + 'model/phoenix_bird.glb')

  const obj = gltf.scene
  obj.scale.set(.04,.04,.04)

  scene.add(obj)
  obj.visible = false

  
  const mixer = new THREE.AnimationMixer(obj)
  const action = mixer.clipAction( gltf.animations[ 0 ] );
  action.play();
  const animateSpeed = {value: .3}
  emitter.on('animate', ({delta, elapsed}) => {
    mixer.update(delta*animateSpeed.value)
  })
  gui.add(animateSpeed, 'value', 0, 2, .1).name('animateSpeed')



  function createGlassMaterial(customProps = {}) {
    const mat = new THREE.MeshPhysicalNodeMaterial()
    
    // 写入你雷打不动的标准玻璃参数
    // mat.flatShading = true
    mat.side = THREE.DoubleSide
    mat.metalness = 0
    mat.roughness = 0.05
    mat.opacity = 1
    mat.thickness = 1.5
    mat.ior = 1.5
    mat.transmission = 1

    // 允许传入自定义修改（比如有些玻璃想换个颜色或粗糙度）
    Object.assign(mat, customProps)

    return mat
  }


  obj.traverse((child) => {
    // @ts-ignore
    if(child.isMesh){
      const mesh = child as THREE.Mesh
      const tex = (mesh.material as THREE.MeshStandardMaterial).map
      const mat = new THREE.MeshStandardNodeMaterial()
      mat.map = tex
      mesh.material = mat

      const count = mesh.geometry.getAttribute('position').count
      const skinningPosBuffer = instancedArray(count, 'vec3')
      const posBuffer = instancedArray(count, 'vec3')

      // @ts-ignore
      const skinningPos = computeSkinning(mesh) as THREE.Node<'vec3'>

      const updateSkinningPos = Fn(() => {
        const skinningWorldPosition = objectWorldMatrix( mesh ).mul( skinningPos )
        // const offset = mx_noise_vec3(skinningWorldPosition.add(time)).mul(.2)
        skinningPosBuffer.element(instanceIndex).assign(skinningWorldPosition
          // .add(offset)
        )
      })().compute(count)


      const getCol = (idx, idx1) => {
        return sin(
          vec3(3,2,1)
            .add(float(idx).add(float(idx1)).mul(.2))
        ).mul(.5).add(.5).mul(4)
      }

      {
        const geo = new THREE.IcosahedronGeometry(.2, 0)
        const mat = createGlassMaterial()
        const points = new THREE.InstancedMesh(geo, mat, count)
        const vCol = varying(vec3(0))
        mat.positionNode = Fn(() => {
          const pos = skinningPosBuffer.element(instanceIndex)

          const glow = dot(normalLocal, vec3(2.1)).mul(1.6)
          vCol.assign(getCol(instanceIndex, 1).mul(glow))
          return positionLocal.add(pos)
        })()
        mat.colorNode = vCol
        scene.add(points)
      }

      {
        const geo = new THREE.CylinderGeometry(.04,.04,1,5,1)
        geo.rotateX(-Math.PI/2)
        const mat = createGlassMaterial()
        const bars = new THREE.InstancedMesh(geo, mat, count)
        const vCol = varying(vec3(0))
        mat.positionNode = Fn(() => {
          const pos = skinningPosBuffer.element(instanceIndex)
          const pos2 = skinningPosBuffer.element(instanceIndex.add(1))

          vCol.assign(getCol(instanceIndex, instanceIndex.add(1)))

          const dir = pos.sub(pos2).normalize()
          const dist = distance(pos, pos2)
          const pl = positionLocal.mul(vec3(1,1,dist)) // 拉伸长度适应距离
          const show = select(dist.greaterThan(4.5), 0, 1)
          pl.mulAssign(show)

          const cen = pos.add(pos2).div(2)
          let up = vec3(0,1,0)
          const right = cross(dir, up).normalize()
          up = cross(right, dir).normalize()
          const rot = mat3(right, up, dir) // 旋转,链接两个点
          return rot.mul(pl).add(cen)
        })()
        mat.colorNode = vCol
        scene.add(bars)
      }



      emitter.on('animate', () => {
        renderer.compute(updateSkinningPos)
      })
    }
  })


}