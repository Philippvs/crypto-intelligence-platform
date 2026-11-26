export type ExchangeCompatibility = 'DOCUMENTED' | 'UNVERIFIED' | 'UNSUPPORTED'

export type CapabilityKnowledge = 'documented' | 'unsupported' | 'unverified'

export function knowledgeToCompatibility(k: CapabilityKnowledge): ExchangeCompatibility {
  switch (k) {
    case 'documented':
      return 'DOCUMENTED'
    case 'unsupported':
      return 'UNSUPPORTED'
    case 'unverified':
      return 'UNVERIFIED'
  }
}
