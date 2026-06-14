import type {
  DeliveryPlatform,
  RegionCode,
  Stream,
  StreamType,
} from '../types'

// The five reference streaming products monitored by OptiStreamAI.
export const STREAMS: Stream[] = [
  {
    id: 'us-east-hvod',
    name: 'US-East HVOD',
    region: 'US-East',
    type: 'HVOD',
    platform: 'Web',
    baselinePlays: 9200,
  },
  {
    id: 'eu-live',
    name: 'EU-Live',
    region: 'EU',
    type: 'Live',
    platform: 'CTV',
    baselinePlays: 6400,
  },
  {
    id: 'latam-fast',
    name: 'LATAM FAST',
    region: 'LATAM',
    type: 'FAST',
    platform: 'Roku',
    baselinePlays: 4100,
  },
  {
    id: 'mobile-avod',
    name: 'Mobile AVOD',
    region: 'Global',
    type: 'AVOD',
    platform: 'Mobile',
    baselinePlays: 11800,
  },
  {
    id: 'ctv-premium',
    name: 'CTV Premium',
    region: 'US-West',
    type: 'Premium',
    platform: 'CTV',
    baselinePlays: 5200,
  },
]

export const STREAM_BY_ID: Record<string, Stream> = Object.fromEntries(
  STREAMS.map((s) => [s.id, s]),
)

export function streamName(id: string): string {
  return STREAM_BY_ID[id]?.name ?? id
}

export const PLATFORMS: DeliveryPlatform[] = ['Web', 'Mobile', 'CTV', 'Roku']
export const REGIONS: RegionCode[] = [
  'US-East',
  'US-West',
  'EU',
  'LATAM',
  'Global',
]
export const STREAM_TYPES: StreamType[] = [
  'HVOD',
  'Live',
  'FAST',
  'AVOD',
  'Premium',
]
