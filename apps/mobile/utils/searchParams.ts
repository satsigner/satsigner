/** A route param is an array when the URL repeats it: the first one counts. */
export function firstParam(param: string | string[] | undefined) {
  return Array.isArray(param) ? param[0] : param
}
