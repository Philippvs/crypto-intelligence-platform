/** One exchange does not list the pair. */
export class UnknownSymbolError extends Error {
  override name = 'UnknownSymbolError'
}

/** No known exchange currently trades the pair; retrying will not help. */
export class UnsupportedMarketError extends Error {
  override name = 'UnsupportedMarketError'
}
