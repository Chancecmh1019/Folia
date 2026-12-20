import React from 'react';
import * as THREE from 'three';
import { UNSUNG_UNIT_OPACITY } from './dioramaSceneConstants';
import { type PlacedUnitRaster } from './dioramaSceneTypes';
import { type DioramaUnitPlanes } from './dioramaSceneFrame';

// src/components/visualizer/diorama/DioramaActiveUnitPlanes.tsx
// 當前行逐單元的三層平面：普通輝光（疊加的心象輝光柵格）、靈魂出竅（疊加的清晰副本）、字身。
// 只負責掛載與登記材質 / 網格引用，每幀的顏色、透明度與位移由 dioramaSceneFrame 寫入。
// 每個單元的三層平面放在同一個 group 裡，智慧動感模式下正在唱的字隨拍跳起時整體移動（DioramaScene）；
// 平時 group 不動，畫面和不分組時一樣。

interface DioramaActiveUnitPlanesProps {
    units: readonly PlacedUnitRaster[];
    /** Filled by the ref callbacks; read by updateDioramaActiveUnits every frame. */
    planes: DioramaUnitPlanes;
    primaryColor: string;
    accentColor: string;
}

export const DioramaActiveUnitPlanes: React.FC<DioramaActiveUnitPlanesProps> = ({ units, planes, primaryColor, accentColor }) => (
    <>
        {units.map((placed, unitIndex) => (
            <group key={unitIndex} ref={el => { planes.unitGroups[unitIndex] = el; }}>
                <mesh
                    ref={el => { planes.glowMeshes[unitIndex] = el; }}
                    visible={false}
                    position={[placed.centerX, 0, -0.01]}
                    renderOrder={17}
                >
                    <planeGeometry args={[placed.width, placed.height]} />
                    <meshBasicMaterial
                        ref={el => { planes.glowMats[unitIndex] = el; }}
                        map={placed.raster.glowTexture}
                        transparent
                        opacity={0}
                        depthTest={false}
                        depthWrite={false}
                        blending={THREE.AdditiveBlending}
                        color={accentColor}
                    />
                </mesh>
                {/* 靈魂出竅 ghost: the CRISP base raster (not the blurred glow) drawn
                    additively; useFrame lifts/swells/fades it as its envelope releases. */}
                <mesh
                    ref={el => { planes.soulMeshes[unitIndex] = el; }}
                    visible={false}
                    position={[placed.centerX, 0, -0.005]}
                    renderOrder={18}
                >
                    <planeGeometry args={[placed.width, placed.height]} />
                    <meshBasicMaterial
                        ref={el => { planes.soulMats[unitIndex] = el; }}
                        map={placed.raster.baseTexture}
                        transparent
                        opacity={0}
                        depthTest={false}
                        depthWrite={false}
                        blending={THREE.AdditiveBlending}
                        color={accentColor}
                    />
                </mesh>
                <mesh position={[placed.centerX, 0, 0]} renderOrder={19}>
                    <planeGeometry args={[placed.width, placed.height]} />
                    <meshBasicMaterial
                        ref={el => { planes.baseMats[unitIndex] = el; }}
                        map={placed.raster.baseTexture}
                        transparent
                        opacity={UNSUNG_UNIT_OPACITY}
                        depthTest={false}
                        depthWrite={false}
                        color={primaryColor}
                    />
                </mesh>
            </group>
        ))}
    </>
);
