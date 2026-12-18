// Architecture vocabulary derived from a settlement biome.
import { BIOME, RES_INFO } from '../../../content/index';
import type { Town } from '../world';
import type { SettlementStyle } from './types';

function goodsName(t: Town) {
  const goods = BIOME[t.biome]?.goods?.cheap ?? [];
  const names = goods.slice(0, 3).map((g) => RES_INFO[g]?.name.toLowerCase()).filter(Boolean);
  return names.length ? names.join(', ') : 'whatever the road brings';
}

export function settlementStyle(t: Town): SettlementStyle {
  const b = BIOME[t.biome];
  const tags = new Set(b?.tags ?? []);
  const goods = b?.goods?.cheap ?? [];
  const has = (...ids: string[]) => ids.some((id) => goods.includes(id));
  const specialty = goodsName(t);
  if (tags.has('volcanic')) return { name: 'Basalt and brass', wall: '#62585a', trim: '#d8a15d', roof: '#9e4635', roof2: '#6e302a', roofShape: 'flat', foundation: 'stone', detail: 'lanterns', crop: 'rye', specialty };
  if (tags.has('cold') || has('ice')) return { name: 'Snow-proud timber', wall: '#d9e2e7', trim: '#71665c', roof: '#536b7c', roof2: '#3e5363', roofShape: 'steep', foundation: 'snow', detail: 'icicles', crop: 'rye', specialty };
  if (tags.has('magic') || has('crystal') || has('starmetal')) return { name: 'Pale stone and crystal', wall: '#d5c9e5', trim: '#705394', roof: '#7556aa', roof2: '#4f3d7a', roofShape: 'steep', foundation: 'stone', detail: 'crystals', crop: 'glowbeans', specialty };
  if (tags.has('hot') && tags.has('dry')) return { name: 'Sun-baked adobe', wall: '#ddb97e', trim: '#8f5b3b', roof: '#b9683c', roof2: '#8e4d32', roofShape: 'flat', foundation: 'dirt', detail: 'flowers', crop: 'dates', specialty };
  if (tags.has('wet') && (tags.has('wooded') || tags.has('hot'))) return { name: 'Stilted greenwood', wall: '#a18a62', trim: '#4d6a3d', roof: '#557a48', roof2: '#3d5c37', roofShape: 'thatch', foundation: 'stilts', detail: 'mushrooms', crop: 'rice', specialty };
  if (tags.has('coastal')) return { name: 'Salt-white and blue', wall: '#efe3c9', trim: '#356b88', roof: '#3b7da3', roof2: '#2a5b7b', roofShape: 'gable', foundation: 'stone', detail: 'nets', crop: 'sea kale', specialty };
  if (has('bone')) return { name: 'Bone-white adobe', wall: '#ddd2b4', trim: '#75634c', roof: '#927b61', roof2: '#6f5c49', roofShape: 'flat', foundation: 'dirt', detail: 'bones', crop: 'rye', specialty };
  if (tags.has('rocky')) return { name: 'Cragstone and slate', wall: '#a5a3a0', trim: '#5c585e', roof: '#4f5c6c', roof2: '#384553', roofShape: 'gable', foundation: 'stone', detail: 'lanterns', crop: 'rye', specialty };
  if (tags.has('wooded')) return { name: 'Timber and thatch', wall: '#c9aa7b', trim: '#69462f', roof: '#546f43', roof2: '#7d4a36', roofShape: 'gable', foundation: 'dirt', detail: 'flowers', crop: 'beans', specialty };
  if (tags.has('fertile')) return { name: 'Cream wash and terracotta', wall: '#e7d3a6', trim: '#7a543b', roof: '#bd5b38', roof2: '#91412c', roofShape: 'gable', foundation: 'dirt', detail: 'flowers', crop: 'beans', specialty };
  return { name: 'Hearthstone and slate', wall: '#d7c5a2', trim: '#68503d', roof: '#5c6470', roof2: '#424a57', roofShape: 'gable', foundation: 'dirt', detail: 'lanterns', crop: 'wheat', specialty };
}

