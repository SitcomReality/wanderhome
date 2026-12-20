// Settlement plan types and tier metadata.
import { TOWN_RADIUS, type SettlementTier, type Town } from '../world';

export interface SettlementPoint { x: number; y: number }
export interface SettlementHouse extends SettlementPoint { door: SettlementPoint; seed: number }
export interface SettlementRoad { x1: number; y1: number; x2: number; y2: number; width: number; kind: 'street' | 'ring' | 'foot' }

export interface SettlementPlan {
  townKey: string;
  tier: SettlementTier;
  radius: number;
  plaza: number;
  center: SettlementPoint;
  houses: SettlementHouse[];
  workshop: SettlementPoint;
  well: SettlementPoint;
  green: SettlementPoint;
  field: SettlementPoint;
  wild: SettlementPoint;
  gate: SettlementPoint;
  watch: SettlementPoint;
  roads: SettlementRoad[];
  pathNodes: SettlementPoint[];
  pathEdges: [number, number][];
}

export interface SettlementTierInfo {
  label: string;
  icon: string;
  radius: number;
  arms: number;
  plaza: number;
  lanes: number;
  blurb: string;
}

export const SETTLEMENT_TIERS: Record<SettlementTier, SettlementTierInfo> = {
  hamlet: { label: 'hamlet', icon: '🏚️', radius: TOWN_RADIUS.hamlet, arms: 4, plaza: 14, lanes: 2, blurb: 'a handful of roofs and a well that knows everyone' },
  village: { label: 'village', icon: '🏡', radius: TOWN_RADIUS.village, arms: 5, plaza: 19, lanes: 3, blurb: 'a green, a workshop, and opinions about beans' },
  town: { label: 'town', icon: '🏘️', radius: TOWN_RADIUS.town, arms: 6, plaza: 26, lanes: 3, blurb: 'a proper little tangle of streets and chimney smoke' },
  city: { label: 'city', icon: '🏙️', radius: TOWN_RADIUS.city, arms: 8, plaza: 34, lanes: 4, blurb: 'a sprawl of lanes, market awnings and lit windows' },
};

export function settlementTier(t: Town): SettlementTierInfo { return SETTLEMENT_TIERS[t.tier] ?? SETTLEMENT_TIERS.village; }
export function settlementRadius(t: Town) { return settlementTier(t).radius; }

/** Architecture vocabulary: biome first, local materials second, weather as the accent. */
export interface SettlementStyle {
  name: string;
  wall: string;
  trim: string;
  roof: string;
  roof2: string;
  roofShape: 'gable' | 'flat' | 'steep' | 'thatch';
  foundation: 'dirt' | 'stone' | 'stilts' | 'snow';
  detail: 'flowers' | 'icicles' | 'crystals' | 'lanterns' | 'nets' | 'bones' | 'mushrooms' | 'none';
  crop: 'beans' | 'wheat' | 'rye' | 'rice' | 'dates' | 'sea kale' | 'glowbeans';
  specialty: string;
}
