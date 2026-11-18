import type {
  EventConfig, EventDimension, EventOption, EventTemplate, EventTemplatesConfig,
  GameEventDefinition, TemplatedEventDefinition,
} from './types';

function renderText(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match);
}

function stripTemplate(raw: TemplatedEventDefinition): GameEventDefinition {
  return {
    eventId: raw.eventId,
    title: raw.title,
    category: raw.category,
    phase: raw.phase,
    trigger: raw.trigger,
    effects: raw.effects,
    cooldown: raw.cooldown,
    options: raw.options.map((option) => ({
      optionId: option.optionId,
      label: option.label,
      description: option.description,
      effects: { ...option.effects },
    })),
    ...(raw.chainId ? { chainId: raw.chainId } : {}),
    ...(raw.chainNext ? { chainNext: raw.chainNext } : {}),
    ...(raw.cityNarrative ? { cityNarrative: raw.cityNarrative } : {}),
    ...(raw.personalStory ? { personalStory: raw.personalStory } : {}),
  };
}

function buildOption(
  template: EventTemplate['options'][number],
  params: Record<string, string | number>,
  fallback: EventOption | undefined,
): EventOption {
  const effects: Partial<Record<EventDimension, number>> = {};
  template.effects.forEach((dimension) => {
    const value = params[`${template.effectPrefix}_${dimension}`];
    if (typeof value === 'number' && Number.isFinite(value)) {
      effects[dimension] = value;
    }
  });
  const activeDimensions = Object.values(effects).filter((value) => typeof value === 'number' && value !== 0);
  if (activeDimensions.length < 2 && fallback) {
    return {
      optionId: fallback.optionId,
      label: fallback.label,
      description: fallback.description,
      effects: { ...fallback.effects },
    };
  }
  return {
    optionId: renderText(template.optionId, params),
    label: renderText(template.label, params),
    description: renderText(template.description, params),
    effects,
  };
}

/**
 * 由「模板 + 参数」还原出与手写事件完全同构的事件定义。
 * 无模板或参数不足时回退到 events.json 的原始字段，保持既有接口兼容。
 */
export function generateEvent(
  raw: TemplatedEventDefinition,
  templates: EventTemplatesConfig,
): GameEventDefinition {
  const base = stripTemplate(raw);
  if (!raw.templateId) {
    return base;
  }
  const template = templates.templates.find((item) => item.templateId === raw.templateId);
  if (!template) {
    return base;
  }
  const params = raw.params ?? {};
  return {
    ...base,
    title: renderText(template.title, params),
    options: template.options.map((option) => buildOption(
      option,
      params,
      raw.options.find((candidate) => candidate.optionId === option.optionId),
    )),
  };
}

export function generateEvents(events: EventConfig, templates: EventTemplatesConfig): EventConfig {
  return events.map((event) => generateEvent(event as TemplatedEventDefinition, templates));
}

export function isTemplatedEvent(event: GameEventDefinition | TemplatedEventDefinition): boolean {
  return Boolean((event as TemplatedEventDefinition).templateId);
}
