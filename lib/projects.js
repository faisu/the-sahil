import { SCHEDULE } from './materialSchedule';
import { KK_PANOS } from './kkPanos';
// Registry of the projects hosted by this site: Krishna Kaveri, the demonstration project. A project is data
// (below) for the scroll tour (components/GsapTour.jsx) and the 3D showroom (components/Showroom.jsx), both on
// lib/projectStage.js. Model frame: glTF Y-up metres, ground = 0, centred on the staircase of the typical plan
// (x east, z south).

const kkLevels = [['G', 0.15, 'Stilt'], ['F01', 2.65, '1st floor'], ['F02', 5.35, '2nd floor'], ['F03', 8.05, '3rd floor'], ['F04', 10.75, '4th floor'], ['F05', 13.45, '5th floor'], ['T', 16.15, 'Terrace']];

export const PROJECTS = {
  'krishna-kaveri': {
    slug: 'krishna-kaveri', kind: 'gsap', href: '/krishna-kaveri',
    name: 'Krishna Kaveri', tagline: 'Twelve homes, two wings, one courtyard', place: 'Gaonthan village road · Mumbai suburbs',
    developer: 'Dadamiya Infrastructure LLP', type: 'Stilt + 5 · 2 BHK, 1 BHK and compact 1 BHK',
    facts: [['G+5', 'storeys'], ['12', 'flats per floor'], ['3', 'unit types']],
    accent: '#c47a2c', accentInk: '#a8641c', card: '/assets/img/kk-render.jpg',
    features: ['Exploded stack', 'Cut-away floor', '3 furnished units', 'By night'],
    blurb: 'A stilt-plus-five building in two wings around an open inner chowk, lifts and staircases in each wing, every flat furnished from the architect’s furniture and electrical drawings.',
    models: { core: 'kk_core', detail: 'kk_detail' },
    levels: kkLevels, floorH: 2.7, typical: 'F03',
    // model-frame extents (metres): building footprint and the plot, used for framing and floor picking
    bounds: { x: [-15.6, 15.6], z: [-13.0, 13.0], plot: { x: [-20, 19.5], z: [-15.3, 15.1] } },
    center: [0, 8.2, 0], wall: 0xf2cda0,
    // real look (showroom): the peach of the architect's April render, the baked shading atlas, the road side
    paint: SCHEDULE.ext_wall, schedule: SCHEDULE, ao: 'kk_ao', unitLight: true, road: { side: '-z' },   // the gate, canopy and signs are on the north side
    cars: 'stilt',   // cars parked in the stilt as drawn on the stilt plan; none on the indicative road
    // the bays of the stilt plan as [x, z, heading of the bonnet] (read from the kit cars of the building model), for the modelled cars of lib/cars.js
    carSpots: [[12.63,-5.19,3.1416],[8.33,8.91,-1.5708],[-4.93,8.45,-1.5708],[5.06,8.45,-1.5708],[12.63,5.15,3.1416],[-8.32,8.93,-1.5708],[-8.37,-8.85,-1.5708],[8.33,-8.95,-1.5708],[12.56,-8.7,-1.5708],[11.68,2.38,3.1416],[11.68,-2.4,3.1416],[-4.8,-8.45,-1.5708],[5.05,-8.35,-1.5708],[1.56,8.43,-1.5708],[-1.6,8.45,-1.5708],[-1.69,-8.45,-1.5708],[12.56,8.7,-1.5708],[-12.23,2.37,3.1416],[-12.56,8.8,-1.5708],[-12.75,5.16,3.1416],[-12.73,-5.18,3.1416],[-12.56,-8.8,-1.5708]], carY: 0.15,
    // floors that repeat the typical plan: each shows its flats as blocks until one is opened
    flatLevels: ['F01', 'F02', 'F03', 'F04', 'F05'],
    // ground-floor walk (showroom): eye-level stops on the stilt, from the labels of the stilt floor plan; look = compass heading
    // the lifts (lib/lifts.js): lobby face of the shaft wall, the way into the shaft along x, clear shaft behind the wall
    // the flats' entrance doors (lib/doors.js): jambs of the unmirrored flat on the wall's centre line, and the way in. The
    // numbers are provisional (floor, then 01-06 round wing A and 07-12 round wing B) until the developer's numbering is known.
    entryDoors: { h: 2.1, wall: 0.4, list: { A: { hinge: [-5.17, -2.24], end: [-6.15, -2.24], in: [0, -1] }, B: { hinge: [-6.27, -2.11], end: [-6.27, -1.12], in: [-1, 0] }, C: { hinge: [-4.93, -2.24], end: [-3.95, -2.24], in: [0, -1] } },
      number: (level, f) => (parseInt(level.replace(/\D/g, ''), 10) || 0) * 100 + ({ 'C,1': 1, 'A,1': 2, 'B,1': 3, 'B,-1': 4, 'A,-1': 5, 'C,-1': 6 }[`${f.type},${f.sz}`] || 0) + (f.sx > 0 ? 6 : 0) },
    lifts: { door: 0.9, wall: 0.2, list: [{ id: 'a', face: 6.18, dir: 1, z: 0, depth: 1.9, width: 1.8 }, { id: 'b', face: -6.18, dir: -1, z: 0, depth: 1.9, width: 1.8 }] },
    // residents' name board on the east wall of the entrance lobby (drawn by lib/lifts.js; name slots left empty)
    nameBoard: { title: 'KRISHNA KAVERI', from: [1.7, -8.6], dir: [1, 0], y: 1.65, w: 1.5 },
    groundTour: [
      { id: 'gate', label: 'Gate', at: [16.1, -12.6], look: 190, note: '4.30 m gate on the north boundary' },
      { id: 'entrance', label: 'Entrance', at: [-4.2, -13.9], look: 100, note: 'Canopy over the entrance, 3 m driveway' },
      { id: 'lobby', label: 'Entrance lobby', at: [1.7, -9.8], look: 180, note: 'Entrance lobby between the two wings' },
      { id: 'chowk', label: 'Inner chowk', at: [0.1, -0.3], look: 0, pitch: 38, note: 'Open to the sky above' },
      { id: 'lift-a', label: 'Lift lobby A', at: [4.5, 0.0], look: 90, note: 'Lift and staircase of wing A' },
      { id: 'lift-b', label: 'Lift lobby B', at: [-4.5, 0.0], look: 270, note: 'Lift and staircase of wing B' },
      { id: 'fitness', label: 'Fitness centre', at: [-9.5, -2.9], look: 270, note: 'Fitness centre, 7.95 × 2.60 m' },
      { id: 'office', label: 'Society office', at: [-1.9, 3.35], look: 252, note: 'Society office, 4.76 × 2.80 m' },
      { id: 'parking', label: 'Stilt parking', at: [7.5, 13.3], look: 290, note: 'Car parking under the building' },
      { id: 'drive', label: 'Driveway', at: [-1.3, 13.1], look: 90, note: '3 m driveway around the building' },
    ],
    viewFrom: 'north', hour: 9,   // morning sun rakes the east face beside the gate   // showroom presets look from the gate side, as the architect's render does
    stills: { base: '/assets/img/kk', views: ['facade', 'aerial', 'entrance', 'terrace'], units: { A: { living: true, panos: KK_PANOS.A, pano: { heading: -185 } }, B: { living: true, panos: KK_PANOS.B, pano: { heading: -150 } }, C: { living: true, panos: KK_PANOS.C, pano: { heading: -120 } } } },
    units: [
      { id: 'A', model: 'kk_unit_A', name: 'Unit A · 2 BHK corner flat', carpet: '52.9 m²', rooms: 'Living/dining 3.20 × 6.40 · kitchen 4.35 × 2.10 · bedrooms 4.05 × 2.75 and 3.05 × 2.75 · two toilets', bounds: { x: [-15.55, -4.98], z: [-12.0, -2.15] }, outline: [[-15.53, -6.57], [-8.33, -6.57], [-8.33, -2.17], [-5.01, -2.17], [-5.01, -12.02], [-15.53, -12.02]], at: [-10.15, -8.6] },
      { id: 'B', model: 'kk_unit_B', name: 'Unit B · 1 BHK with alcove kitchen', carpet: '33.2 m²', rooms: 'Living/dining 5.80 × 2.60 · alcove kitchen 2.65 × 1.95 · bedroom 3.90 × 2.65 · two toilets', bounds: { x: [-15.55, -8.3], z: [-6.6, 1.4] }, outline: [[-15.53, -6.57], [-8.33, -6.57], [-8.33, -1.04], [-11.31, -1.04], [-11.31, 1.08], [-15.53, 1.08]], outlineAcross: [[-15.53, -6.57], [-8.33, -6.57], [-8.33, 1.08], [-12.47, 1.08], [-12.47, -1.04], [-15.53, -1.04]], at: [-11.9, -3.3] },
      { id: 'C', model: 'kk_unit_C', name: 'Unit C · compact 1 BHK', carpet: '35.1 m²', rooms: 'Living/dining 2.75 × 5.80 · kitchen 2.05 × 2.55 · bedroom 3.20 × 3.35 · two toilets', bounds: { x: [-5.03, 0.1], z: [-12.0, -2.15] }, outline: [[-5.01, -12.02], [0, -12.02], [0, -2.17], [-5.01, -2.17]], at: [-2.4, -7.1] },
    ],
    // finished cut-away of the typical floor: the twelve flats are mirror copies of A, B and C about
    // the model axes. B's alcove strip straddles z = 0: each B has the alcove on its own side of the shaft, so the
    // strip of the flat across the axis is this flat's strip turned half round about the shaft (x = turn, z = 0)
    finish: {
      copies: [[1, 1], [-1, 1], [1, -1], [-1, -1]], dedupe: { B: 1.45 }, turn: { B: -11.89 }, floor: 'marble_01', view: 1.2,
      hotspots: [
        { id: 'A', at: [10.15, 7.1], label: 'Unit A · 2 BHK', unit: 'A' },
        { id: 'B', at: [12.6, 3.6], label: 'Unit B · 1 BHK', unit: 'B' },
        { id: 'C', at: [2.35, 7.1], label: 'Unit C · 1 BHK', unit: 'C' },
        { id: 'chowk', at: [0, 0], label: 'Inner chowk', title: 'Open-to-sky inner chowk', lines: ['Shared courtyard between the two wings, open from the stilt to the sky', 'Lobby windows of both wings look into it', 'Brings daylight and cross-ventilation to the lift lobbies'] },
        { id: 'core', at: [6.6, -0.8], label: 'Lift & staircase', title: 'Lift and staircase, wing A', lines: ['One lift and one three-flight staircase per wing', 'Lift lobby opens onto the chowk', 'Six flats reached from each core'] },
        { id: 'avs', at: [9.2, 5.8], label: 'A.V.S. shafts', title: 'Air-ventilation shafts', lines: ['Toilets and kitchens ventilate into A.V.S. shafts', 'The shafts read as white vertical boxes on the façade', 'Finished with parapeted tops on the terrace'] },
        { id: 'chajja', at: [15.4, 1.2], label: '1.2 m chajjas', title: 'Chajjas over the alcove bays', lines: ['1.2 m projections shade the alcove windows', 'Window sills at 0.80 m, heads at 2.45 m', 'MS grills on the windows'] },
      ],
      schedule: {
        note: 'Carpet areas measured on the 3D model from the architect’s typical plan; four flats of each type on every floor (mirror copies).',
        rows: [
          { flat: 'Unit A', type: '2 BHK corner', count: 4, area: 52.9, rooms: 'Living/dining 3.20 × 6.40 · kitchen 4.35 × 2.10 · bedrooms 4.05 × 2.75, 3.05 × 2.75 · two toilets' },
          { flat: 'Unit B', type: '1 BHK + alcove kitchen', count: 4, area: 33.2, rooms: 'Living/dining 5.80 × 2.60 · alcove kitchen 2.65 × 1.95 · bedroom 3.90 × 2.65 · two toilets' },
          { flat: 'Unit C', type: 'Compact 1 BHK', count: 4, area: 35.1, rooms: 'Living/dining 2.75 × 5.80 · kitchen 2.05 × 2.55 · bedroom 3.20 × 3.35 · two toilets' },
        ],
      },
    },
    story: [
      { id: 'arrive', step: '01 · Arrival', kicker: 'Dadamiya Infrastructure LLP', title: 'Krishna Kaveri', copy: 'Twelve homes on each of five floors, in two wings that share an open-to-sky inner chowk. Stilt parking below, a terrace above, white ventilation shafts drawing vertical lines up the peach façade.' },
      { id: 'stilt', step: '02 · Stilt floor', kicker: 'Ground level', title: 'Park under the building', copy: 'Cars park on the stilt floor around the two cores. The entrance lobby, society office, fitness centre and meter room sit between the columns; a 3 m driveway rings the plot inside the compound wall.' },
      { id: 'stack', step: '03 · The stack', kicker: 'Five typical floors', title: 'Every floor, pulled apart', copy: 'The floors lift away from each other to show the repeating plan: two lifts, two staircases, the chowk in the middle and the flats wrapped around it.' },
      { id: 'floor', step: '04 · Typical floor', kicker: 'Cut away at the 3rd floor', title: 'Twelve flats, three types', copy: 'Each wing has a 2 BHK at the corner, a 1 BHK with an alcove kitchen beside the lift and a compact 1 BHK facing the chowk, mirrored on both sides. All twelve are furnished.' },
      { id: 'unitA', step: '05 · Unit A', kicker: '2 BHK · corner', title: 'Unit A', unit: 'A' },
      { id: 'unitB', step: '06 · Unit B', kicker: '1 BHK · alcove kitchen', title: 'Unit B', unit: 'B' },
      { id: 'unitC', step: '07 · Unit C', kicker: 'Compact 1 BHK', title: 'Unit C', unit: 'C' },
      { id: 'terrace', step: '08 · Terrace', kicker: '+16.15 m', title: 'The terrace', copy: 'Lift and stair headrooms rise over the chowk, the ventilation shafts finish in parapeted boxes, and the 1.2 m chajjas wrap the alcove bays.' },
      { id: 'night', step: '09 · By night', kicker: 'Evening', title: 'Lit from within', copy: 'Warm light in the windows, the courtyard open to the sky.' },
    ],
  },
};

export const PROJECT_LIST = Object.values(PROJECTS);
export const getProject = (slug) => PROJECTS[slug] || null;
export const levelLabelOf = (project, level) => (project.levels.find((l) => l[0] === level) || [])[2] || level;
