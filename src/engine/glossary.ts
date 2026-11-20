import { glossary as glossaryConfig } from '../config';
import type { GlossaryConfig, GlossaryTerm } from '../engine/types';

export interface TermCard {
  termId: string;
  term: string;
  definition: string;
  systems: string[];
  configFields: string[];
}

export function searchGlossary(
  query: string,
  config: GlossaryConfig = glossaryConfig,
): GlossaryTerm[] {
  const keyword = query.trim().toLowerCase();
  if (!keyword) {
    return config.terms.map((term) => ({ ...term }));
  }
  return config.terms
    .filter((term) => [term.term, ...term.aliases, term.definition, ...term.systems, ...term.configFields]
      .some((text) => text.toLowerCase().includes(keyword)))
    .map((term) => ({ ...term }));
}

export function findTermById(
  termId: string,
  config: GlossaryConfig = glossaryConfig,
): GlossaryTerm | undefined {
  const found = config.terms.find((term) => term.termId === termId);
  return found ? { ...found } : undefined;
}

export function findTermByName(
  name: string,
  config: GlossaryConfig = glossaryConfig,
): GlossaryTerm | undefined {
  const found = config.terms.find((term) =>
    term.term === name || term.aliases.includes(name));
  return found ? { ...found } : undefined;
}

export function buildTermCard(term: GlossaryTerm): TermCard {
  return {
    termId: term.termId,
    term: term.term,
    definition: term.definition,
    systems: [...term.systems],
    configFields: [...term.configFields],
  };
}

export function getGlossaryLabels(): Record<string, string> {
  return { ...glossaryConfig.ui };
}
