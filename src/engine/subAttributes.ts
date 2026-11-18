import type { RNG } from './rng';
import type {
  AttributeKey, Player, PlayerAttributesConfig, SubAttributeKey, SubAttributeMap, SubParentKey,
} from './types';

const SUB_PARENTS: Record<SubAttributeKey, SubParentKey> = {
  three: 'off', mid: 'off', finish: 'off', ft: 'off', drive: 'off', offBall: 'off',
  steal: 'def', block: 'def', switch: 'def', rimProtect: 'def', contest: 'def',
  offReb: 'reb', defReb: 'reb',
  assist: 'plm', handle: 'plm', vision: 'plm',
  speed: 'sta', burst: 'sta', endurance: 'sta',
  clutch: 'exp', playoffExp: 'exp', leadership: 'exp',
  pressure: 'mental', stability: 'mental', desire: 'mental',
};

const SUB_LABELS: Record<SubAttributeKey, string> = {
  three: '三分', mid: '中投', finish: '终结', ft: '罚球', drive: '突破', offBall: '无球',
  steal: '抢断', block: '盖帽', switch: '换防', rimProtect: '护框', contest: '干扰',
  offReb: '前场板', defReb: '后场板',
  assist: '传球', handle: '控球', vision: '视野',
  speed: '速度', burst: '爆发', endurance: '耐力',
  clutch: '关键球', playoffExp: '季后赛经验', leadership: '领导力',
  pressure: '抗压', stability: '稳定', desire: '求胜欲',
};

export interface SubAttributeSummary {
  headline: string;
  strengths: string[];
  weaknesses: string[];
  mentalNote: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parentValue(parent: SubParentKey, attributes: Player['attributes']): number {
  if (parent === 'mental') {
    return (attributes.plm + attributes.exp) / 2;
  }
  return attributes[parent as AttributeKey];
}

export function generateSubAttributes(
  attributes: Player['attributes'],
  rng: RNG,
  config: PlayerAttributesConfig,
): SubAttributeMap {
  const sub: SubAttributeMap = {};
  const { sub: schema, subOffsetMin, subOffsetMax } = config.attributeSchema;
  (Object.keys(schema) as SubParentKey[]).forEach((parent) => {
    const base = parentValue(parent, attributes);
    schema[parent].forEach((key) => {
      const offset = rng.nextInt(subOffsetMin, subOffsetMax);
      sub[key as SubAttributeKey] = clamp(
        Math.round(base + offset),
        config.attributesMin,
        config.attributesMax,
      );
    });
  });
  return sub;
}

export function getSubAttribute(player: Player, key: SubAttributeKey): number {
  const stored = player.attributes.sub?.[key];
  if (typeof stored === 'number') {
    return stored;
  }
  return Math.round(parentValue(SUB_PARENTS[key], player.attributes));
}

export function getSubSummary(player: Player, config?: PlayerAttributesConfig): SubAttributeSummary {
  const labels = config?.attributeSchema.subLabels ?? SUB_LABELS;
  const gap = config?.attributeSchema.subOffsetMax ?? 8;
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const entries = Object.entries(SUB_PARENTS) as Array<[SubAttributeKey, SubParentKey]>;
  entries.forEach(([key, parent]) => {
    const value = getSubAttribute(player, key);
    const delta = value - parentValue(parent, player.attributes);
    if (delta >= gap) {
      strengths.push(`${labels[key] ?? SUB_LABELS[key]}强`);
    } else if (delta <= -gap) {
      weaknesses.push(`${labels[key] ?? SUB_LABELS[key]}偏弱`);
    }
  });

  const mentalKeys: SubAttributeKey[] = ['clutch', 'playoffExp', 'leadership', 'pressure', 'stability', 'desire'];
  const bestMental = mentalKeys.reduce((best, key) =>
    getSubAttribute(player, key) > getSubAttribute(player, best) ? key : best, mentalKeys[0]);
  const mentalNote = `${labels[bestMental] ?? SUB_LABELS[bestMental]}突出`;

  const headline = [
    strengths.slice(0, 2).join('、') || null,
    weaknesses.slice(0, 2).join('、') || null,
  ].filter(Boolean).join(' / ') || '技术均衡';

  return { headline, strengths, weaknesses, mentalNote };
}
