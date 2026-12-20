import * as THREE from 'three';
import type { MachiMaterials } from '../../engine/materials';
import { MACHI_REFLECT_LAYER } from '../../engine/fx/reflection';
import { BOARD, DOOR, FASCIA, LEVEL, STORE } from './layout';
import { boxSpan, cylinderAt, group, mesh, roundedBox, tubeBetween } from '../../engine/geometry/shapes';

// src/components/visualizer/machi/scenes/konbini/store.ts
// 便利店 Group "Store"：地坪、實牆（外牆 + 內襯）、前右兩面落地玻璃與窗框、對開自動門（兩扇，會動）、
// 屋頂與女兒牆、繞一圈的店招帶（底板 + 三色條）、落水管，以及屋頂的三面廣告塔骨架與射燈。
// 招牌的字面（店招、廣告塔三面）只留出位置，貼圖由 konbiniSigns 掛上。

export interface KonbiniStoreParts {
    group: THREE.Group;
    /** 兩扇門：x 方向滑開；closedX 是關著時的中心。 */
    doorPanels: { object: THREE.Object3D; closedX: number; direction: -1 | 1 }[];
    /** 廣告塔三面的放置（面中心、朝向），招牌模組按它掛字面。 */
    boardFaces: { position: THREE.Vector3; rotationY: number }[];
    /** 店招的兩塊面：前面、右面（中心、朝向、寬高）。 */
    fasciaFaces: { position: THREE.Vector3; rotationY: number; width: number; height: number }[];
    /** 廣告塔頂蓋：中心、三角形（形狀座標 = (x - cx, -(z - cz))）、頂面高度。招牌模組在上面畫屋頂 logo。 */
    boardLid: { center: THREE.Vector3; shape: THREE.Vector2[]; topY: number };
}

const { x0, x1, z0, z1, wall } = STORE;

/** 地坪與實牆（外牆一層、內襯一層，透過玻璃看到的是內襯的顏色）。 */
const buildShell = (materials: MachiMaterials) => {
    const outer = materials.toon('wall');
    const lining = materials.toon('interiorWall');
    const floor = materials.toon('interiorFloor');
    const frame = materials.toon('frame');
    const h = STORE.wallHeight;
    const parts: THREE.Object3D[] = [
        boxSpan(floor, x0, x1, LEVEL.lot - 0.02, LEVEL.floor, z0, z1, { radius: 0.01, name: 'Floor' }),
        // 後牆、左牆、右面後段實牆、前面左端牆垛。
        boxSpan(outer, x0, x1, LEVEL.floor, h, z0, z0 + wall, { name: 'Wall/back' }),
        boxSpan(outer, x0, x0 + wall, LEVEL.floor, h, z0, z1, { name: 'Wall/left' }),
        boxSpan(outer, x1 - wall, x1, LEVEL.floor, h, z0, STORE.rightGlassEnd, { name: 'Wall/rightSolid' }),
        boxSpan(outer, x0, STORE.frontPillarEnd, LEVEL.floor, h, z1 - wall, z1, { name: 'Wall/frontPillar' }),
        // 玻璃上沿到屋頂之間的橫梁（店招掛在它外面）。
        boxSpan(outer, x0, x1, STORE.glassTop, h, z1 - wall, z1, { name: 'Wall/frontTransom' }),
        boxSpan(outer, x1 - wall, x1, STORE.glassTop, h, STORE.rightGlassEnd, z1, { name: 'Wall/rightTransom' }),
        // 內襯：比外牆薄一點，往裡退。
        boxSpan(lining, x0 + wall, x1 - wall, LEVEL.floor, h - 0.05, z0 + wall, z0 + wall + 0.02, { radius: 0.005, name: 'Lining/back' }),
        boxSpan(lining, x0 + wall, x0 + wall + 0.02, LEVEL.floor, h - 0.05, z0 + wall, z1 - wall, { radius: 0.005, name: 'Lining/left' }),
        boxSpan(lining, x1 - wall - 0.02, x1 - wall, LEVEL.floor, h - 0.05, z0 + wall, STORE.rightGlassEnd, { radius: 0.005, name: 'Lining/right' }),
        // 轉角立柱與玻璃下沿的踢腳。
        boxSpan(frame, x1 - 0.12, x1, LEVEL.floor, STORE.glassTop, z1 - 0.12, z1, { radius: 0.015, name: 'CornerPost' }),
        boxSpan(frame, STORE.frontPillarEnd, x1, LEVEL.floor, STORE.glassBottom, z1 - 0.1, z1, { radius: 0.01, name: 'Kick/front' }),
        boxSpan(frame, x1 - 0.1, x1, LEVEL.floor, STORE.glassBottom, STORE.rightGlassEnd, z1, { radius: 0.01, name: 'Kick/right' }),
        boxSpan(frame, STORE.frontPillarEnd, x1, STORE.glassTop - 0.05, STORE.glassTop + 0.02, z1 - 0.1, z1, { radius: 0.01, name: 'Head/front' }),
        boxSpan(frame, x1 - 0.1, x1, STORE.glassTop - 0.05, STORE.glassTop + 0.02, STORE.rightGlassEnd, z1, { radius: 0.01, name: 'Head/right' }),
    ];
    return group('Store/Shell', ...parts);
};

/** 落地玻璃：前面門兩側、右面前段；豎框約每 1.25m 一根。 */
const buildGlazing = (materials: MachiMaterials) => {
    const glass = materials.glass;
    const frame = materials.toon('frame');
    const bottom = STORE.glassBottom;
    const top = STORE.glassTop - 0.05;
    const height = top - bottom;
    const parts: THREE.Object3D[] = [];
    const pane = (width: number, x: number, z: number, rotationY: number, name: string) => {
        const geometry = new THREE.PlaneGeometry(width, height);
        const result = mesh(geometry, glass, { name, castShadow: false, receiveShadow: false });
        result.position.set(x, bottom + height / 2, z);
        result.rotation.y = rotationY;
        result.renderOrder = 2;
        return result;
    };
    const frontSpans: [number, number][] = [[STORE.frontPillarEnd, DOOR.x0 - 0.08], [DOOR.x1 + 0.08, x1 - 0.12]];
    frontSpans.forEach(([a, b], index) => {
        parts.push(pane(b - a, (a + b) / 2, z1 - 0.05, 0, `Glass/front${index}`));
        const count = Math.max(1, Math.round((b - a) / 1.25));
        for (let i = 0; i <= count; i += 1) {
            const x = a + ((b - a) * i) / count;
            parts.push(boxSpan(frame, x - 0.03, x + 0.03, bottom, top, z1 - 0.09, z1 - 0.01, { radius: 0.01, name: 'Mullion' }));
        }
    });
    // 只在倒影裡出現的“櫥窗光”：店裡亮著的那一片，倒影不用再把整個店內畫一遍。
    const windowGlow = materials.glow('warmWindow');
    const standIn = (width: number, x: number, z: number, rotationY: number) => {
        const plane = mesh(new THREE.PlaneGeometry(width, height * 0.92), windowGlow, { name: 'ReflectionWindow', castShadow: false, receiveShadow: false });
        plane.position.set(x, bottom + height * 0.5, z);
        plane.rotation.y = rotationY;
        plane.layers.set(MACHI_REFLECT_LAYER);
        parts.push(plane);
    };
    standIn(x1 - STORE.frontPillarEnd - 0.2, (STORE.frontPillarEnd + x1) / 2, z1 - 0.2, 0);
    standIn(z1 - STORE.rightGlassEnd - 0.2, x1 - 0.2, (z1 + STORE.rightGlassEnd) / 2, Math.PI / 2);
    const rightSpan: [number, number] = [STORE.rightGlassEnd, z1 - 0.12];
    parts.push(pane(rightSpan[1] - rightSpan[0], x1 - 0.05, (rightSpan[0] + rightSpan[1]) / 2, Math.PI / 2, 'Glass/right'));
    const rightCount = Math.max(1, Math.round((rightSpan[1] - rightSpan[0]) / 1.25));
    for (let i = 0; i <= rightCount; i += 1) {
        const z = rightSpan[0] + ((rightSpan[1] - rightSpan[0]) * i) / rightCount;
        parts.push(boxSpan(frame, x1 - 0.09, x1 - 0.01, bottom, top, z - 0.03, z + 0.03, { radius: 0.01, name: 'Mullion' }));
    }
    return group('Store/Glazing', ...parts);
};

/** 對開自動門：門框、門上感應器、兩扇帶框的玻璃門（各自是一個會動的 Group）。 */
const buildDoor = (materials: MachiMaterials) => {
    const frame = materials.toon('frame');
    const darkMetal = materials.toon('darkMetal');
    const glass = materials.glass;
    const panelHeight = DOOR.height - LEVEL.floor - 0.02;
    const mid = (DOOR.x0 + DOOR.x1) / 2;
    const z = z1 + 0.035;
    const parts: THREE.Object3D[] = [
        boxSpan(frame, DOOR.x0 - 0.08, DOOR.x0, LEVEL.floor, STORE.glassTop, z1 - 0.1, z1 + 0.08, { radius: 0.01, name: 'Jamb/left' }),
        boxSpan(frame, DOOR.x1, DOOR.x1 + 0.08, LEVEL.floor, STORE.glassTop, z1 - 0.1, z1 + 0.08, { radius: 0.01, name: 'Jamb/right' }),
        boxSpan(frame, DOOR.x0 - 0.9, DOOR.x1 + 0.9, DOOR.height, DOOR.height + 0.16, z1 - 0.02, z1 + 0.1, { radius: 0.015, name: 'Header' }),
        boxSpan(darkMetal, mid - 0.18, mid + 0.18, DOOR.height - 0.07, DOOR.height, z1 + 0.04, z1 + 0.11, { radius: 0.012, name: 'Sensor' }),
        // 門裡門外的地墊。
        boxSpan(materials.toon('rubber'), DOOR.x0 - 0.1, DOOR.x1 + 0.1, LEVEL.lot, LEVEL.lot + 0.012, z1 + 0.12, z1 + 0.85, { radius: 0.006, name: 'Mat/out' }),
        boxSpan(materials.toon('rubber'), DOOR.x0, DOOR.x1, LEVEL.floor, LEVEL.floor + 0.01, z1 - 0.9, z1 - 0.12, { radius: 0.006, name: 'Mat/in' }),
    ];
    // 門上方的固定玻璃。
    const transom = mesh(new THREE.PlaneGeometry(DOOR.x1 - DOOR.x0, STORE.glassTop - DOOR.height - 0.16), glass, { name: 'Glass/transom', castShadow: false, receiveShadow: false });
    transom.position.set(mid, (DOOR.height + 0.16 + STORE.glassTop) / 2, z1 - 0.05);
    transom.renderOrder = 2;
    parts.push(transom);

    const panels: KonbiniStoreParts['doorPanels'] = [];
    ([-1, 1] as const).forEach(direction => {
        const w = DOOR.panelWidth;
        const panelGlass = mesh(new THREE.PlaneGeometry(w - 0.1, panelHeight - 0.14), glass, { name: 'Glass', castShadow: false, receiveShadow: false });
        panelGlass.position.set(0, panelHeight / 2 + 0.02, 0);
        panelGlass.renderOrder = 2;
        const rails = [
            boxSpan(frame, -w / 2, -w / 2 + 0.05, 0, panelHeight, -0.025, 0.025, { radius: 0.01, name: 'Stile' }),
            boxSpan(frame, w / 2 - 0.05, w / 2, 0, panelHeight, -0.025, 0.025, { radius: 0.01, name: 'Stile' }),
            boxSpan(frame, -w / 2, w / 2, 0, 0.09, -0.025, 0.025, { radius: 0.01, name: 'Rail' }),
            boxSpan(frame, -w / 2, w / 2, panelHeight - 0.05, panelHeight, -0.025, 0.025, { radius: 0.01, name: 'Rail' }),
            boxSpan(darkMetal, -0.02, 0.02, 0.9, 1.25, 0.025, 0.045, { radius: 0.008, name: 'Pull' }),
        ];
        const panel = group(direction < 0 ? 'Door/left' : 'Door/right', ...rails, panelGlass);
        panel.userData.dynamic = true;
        const closedX = mid + direction * (w / 2 - 0.02);
        panel.position.set(closedX, LEVEL.floor + 0.01, z);
        panels.push({ object: panel, closedX, direction });
        parts.push(panel);
    });
    return { group: group('Store/Door', ...parts), panels };
};

/** 屋頂、女兒牆、落水管。 */
const buildRoof = (materials: MachiMaterials) => {
    const roof = materials.toon('roof');
    const trim = materials.toon('trim');
    const o = STORE.overhang;
    const top = STORE.roofTop;
    const p = STORE.parapetTop;
    const t = 0.1;
    const parts: THREE.Object3D[] = [
        boxSpan(roof, x0 - o, x1 + o, STORE.wallHeight, top, z0 - o, z1 + o, { radius: 0.025, name: 'Slab' }),
        boxSpan(trim, x0 - o, x1 + o, top, p, z0 - o, z0 - o + t, { radius: 0.02, name: 'Parapet/back' }),
        boxSpan(trim, x0 - o, x1 + o, top, p, z1 + o - t, z1 + o, { radius: 0.02, name: 'Parapet/front' }),
        boxSpan(trim, x0 - o, x0 - o + t, top, p, z0 - o, z1 + o, { radius: 0.02, name: 'Parapet/left' }),
        boxSpan(trim, x1 + o - t, x1 + o, top, p, z0 - o, z1 + o, { radius: 0.02, name: 'Parapet/right' }),
    ];
    // 落水管：前左角，從女兒牆下沿順牆到地面，底部一個彎頭朝外。
    const pipe = materials.toon('metal');
    const px = x0 - 0.06;
    const pz = z1 - 0.12;
    parts.push(cylinderAt(pipe, 0.045, top - LEVEL.lot - 0.2, [px, LEVEL.lot + 0.2, pz], { segments: 10, name: 'Downspout' }));
    parts.push(tubeBetween(pipe, new THREE.Vector3(px, LEVEL.lot + 0.22, pz), new THREE.Vector3(px - 0.05, LEVEL.lot + 0.06, pz + 0.2), 0.045, { name: 'Downspout/elbow' }));
    parts.push(tubeBetween(pipe, new THREE.Vector3(px, top - 0.02, pz), new THREE.Vector3(px + 0.18, top - 0.02, pz + 0.2), 0.04, { name: 'Downspout/head' }));
    return group('Store/Roof', ...parts);
};

/** 店招帶：前面、右面各一塊燈箱底板，上沿一條、下沿兩條三色條。字面貼圖另掛。 */
const buildFascia = (materials: MachiMaterials) => {
    const base = materials.toon('signBase');
    const d = FASCIA.depth;
    const parts: THREE.Object3D[] = [
        boxSpan(base, x0 - 0.02, x1 + d, FASCIA.y0, FASCIA.y1, z1, z1 + d, { radius: 0.03, name: 'Board/front' }),
        boxSpan(base, x1, x1 + d, FASCIA.y0, FASCIA.y1, z0 + 0.4, z1 + d - 0.01, { radius: 0.03, name: 'Board/right' }),
    ];
    const stripes: [KonbiniMaterialRole, number, number][] = [
        ['brand0', FASCIA.y1 - 0.07, FASCIA.y1 - 0.01],
        ['brand2', FASCIA.y0 + 0.1, FASCIA.y0 + 0.15],
        ['brand0', FASCIA.y0 + 0.03, FASCIA.y0 + 0.08],
    ];
    stripes.forEach(([role, y0, y1], index) => {
        const material = materials.toon(role);
        parts.push(boxSpan(material, x0 - 0.01, x1 + d + 0.01, y0, y1, z1 + d - 0.02, z1 + d + 0.008, { radius: 0.006, name: `Stripe/front${index}` }));
        parts.push(boxSpan(material, x1 + d - 0.02, x1 + d + 0.008, y0, y1, z0 + 0.41, z1 + d, { radius: 0.006, name: `Stripe/right${index}` }));
    });
    const textHeight = (FASCIA.y1 - 0.08) - (FASCIA.y0 + 0.16);
    const textY = (FASCIA.y1 - 0.08 + FASCIA.y0 + 0.16) / 2;
    const faces: KonbiniStoreParts['fasciaFaces'] = [
        { position: new THREE.Vector3((x0 + x1) / 2, textY, z1 + d + 0.006), rotationY: 0, width: x1 - x0 - 0.2, height: textHeight },
        { position: new THREE.Vector3(x1 + d + 0.006, textY, (z0 + 0.4 + z1) / 2), rotationY: Math.PI / 2, width: z1 - z0 - 0.6, height: textHeight },
    ];
    return { group: group('Store/Fascia', ...parts), faces };
};

type KonbiniMaterialRole = 'brand0' | 'brand1' | 'brand2';

/** 屋頂的三面廣告塔：三角柱，每面一塊自發光螢幕（螢幕自己亮，不要射燈），三根立柱與斜撐、頂蓋。 */
const buildBoardTower = (materials: MachiMaterials) => {
    const steel = materials.toon('darkMetal');
    const trim = materials.toon('trim');
    const W = BOARD.faceWidth;
    const H = BOARD.faceHeight;
    const inradius = W / (2 * Math.sqrt(3));
    const circumradius = W / Math.sqrt(3);
    const center = new THREE.Vector3(BOARD.cx, 0, BOARD.cz);
    const parts: THREE.Object3D[] = [];
    const faces: KonbiniStoreParts['boardFaces'] = [];
    const vertices: THREE.Vector3[] = [];
    for (let k = 0; k < 3; k += 1) {
        const a = BOARD.azimuth + (k * 2 * Math.PI) / 3;
        const normal = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const position = center.clone().addScaledVector(normal, inradius + 0.012);
        position.y = BOARD.y0 + H / 2;
        faces.push({ position, rotationY: a });
        // 頂點在相鄰兩面法線的中間方向上。
        const va = a + Math.PI / 3;
        vertices.push(center.clone().add(new THREE.Vector3(Math.sin(va) * circumradius, 0, Math.cos(va) * circumradius)));
    }
    // 三塊螢幕的機箱：每面一塊有厚度的背板，字面貼在外側；上下沿各一根橫梁。中間是空的，從上往下看得見屋頂。
    for (let k = 0; k < 3; k += 1) {
        const a = BOARD.azimuth + (k * 2 * Math.PI) / 3;
        const normal = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const panelCenter = center.clone().addScaledVector(normal, inradius - 0.07);
        const panel = mesh(roundedBox(W + 0.06, H + 0.16, 0.14, 0.03), steel, { name: `Panel${k}` });
        panel.position.set(panelCenter.x, BOARD.y0 + H / 2, panelCenter.z);
        panel.rotation.y = a;
        parts.push(panel);
        [BOARD.y0 + H + 0.1, BOARD.y0 - 0.1].forEach((y, index) => {
            const beam = mesh(roundedBox(W + 0.14, 0.09, 0.2, 0.02), trim, { name: index === 0 ? 'TopBeam' : 'BottomBeam' });
            const beamCenter = center.clone().addScaledVector(normal, inradius - 0.04);
            beam.position.set(beamCenter.x, y, beamCenter.z);
            beam.rotation.y = a;
            parts.push(beam);
        });
        // 頂沿一條霓虹燈帶（主題的霓虹色），讓塔頂讀作亮著的招牌，而不是一塊暗的屋頂。
        const rim = mesh(roundedBox(W + 0.1, 0.04, 0.04, 0.012), materials.glow('neonRim'), { name: 'NeonRim', castShadow: false, receiveShadow: false });
        const rimCenter = center.clone().addScaledVector(normal, inradius + 0.075);
        rim.position.set(rimCenter.x, BOARD.y0 + H + 0.1, rimCenter.z);
        rim.rotation.y = a;
        parts.push(rim);
    }
    // 頂蓋：一塊薄三角板蓋住螢幕機箱內側，從上往下看是一塊平頂，不是空心的三角。
    const lidShape = new THREE.Shape();
    vertices.forEach((vertex, index) => {
        const local = vertex.clone().sub(center).multiplyScalar(1.01);
        if (index === 0) lidShape.moveTo(local.x, -local.z);
        else lidShape.lineTo(local.x, -local.z);
    });
    lidShape.closePath();
    const lidGeometry = new THREE.ExtrudeGeometry(lidShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.015, bevelSegments: 1 });
    lidGeometry.rotateX(-Math.PI / 2);
    const lid = mesh(lidGeometry, materials.toon('metal'), { name: 'Lid' });
    lid.position.set(center.x, BOARD.y0 + H + 0.08, center.z);
    parts.push(lid);
    // 立柱：頂點處從屋頂到頂蓋，加斜撐。
    vertices.forEach((vertex, index) => {
        const inward = center.clone().sub(vertex).setY(0).normalize();
        const foot = vertex.clone().addScaledVector(inward, 0.18);
        parts.push(cylinderAt(steel, 0.06, BOARD.y0 + H + 0.1 - STORE.roofTop, [foot.x, STORE.roofTop, foot.z], { segments: 8, name: `Post${index}` }));
        const brace = foot.clone().addScaledVector(inward, 0.9);
        parts.push(tubeBetween(steel, new THREE.Vector3(brace.x, STORE.roofTop, brace.z), new THREE.Vector3(foot.x, BOARD.y0 - 0.1, foot.z), 0.03, { name: 'Brace' }));
        parts.push(boxSpan(trim, brace.x - 0.14, brace.x + 0.14, STORE.roofTop, STORE.roofTop + 0.06, brace.z - 0.14, brace.z + 0.14, { radius: 0.01, name: 'BracePad' }));
    });
    const lidTop = BOARD.y0 + H + 0.08 + 0.06 + 0.015;
    const lidShapePoints = vertices.map(vertex => {
        const local = vertex.clone().sub(center).multiplyScalar(1.01);
        return new THREE.Vector2(local.x, -local.z);
    });
    return { group: group('Store/BoardTower', ...parts), faces, lid: { center, shape: lidShapePoints, topY: lidTop } };
};

export const buildKonbiniStore = (materials: MachiMaterials, interior: THREE.Object3D): KonbiniStoreParts => {
    const door = buildDoor(materials);
    const fascia = buildFascia(materials);
    const tower = buildBoardTower(materials);
    const store = group(
        'Store',
        buildShell(materials),
        buildGlazing(materials),
        door.group,
        buildRoof(materials),
        fascia.group,
        tower.group,
        interior,
    );
    return {
        group: store,
        doorPanels: door.panels,
        boardFaces: tower.faces,
        fasciaFaces: fascia.faces,
        boardLid: tower.lid,
    };
};
