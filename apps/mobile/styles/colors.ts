export const transparent = 'transparent'

export const white = '#FFFFFF'
export const black = '#000000'

export const gray = {
  100: '#A0A0A0',
  200: '#828282',
  25: '#F5F5F5',
  300: '#777777',
  400: '#686868',
  450: '#606060',
  50: '#F0F0F0',
  500: '#515151',
  600: '#434343',
  700: '#363636',
  75: '#CDCDCD',
  800: '#2D2D2D',
  820: '#2A2A2A',
  830: '#272727',
  850: '#242424',
  855: '#232323',
  860: '#222222',
  875: '#212121',
  880: '#1C1C1C',
  890: '#161616',
  900: '#111111',
  905: '#0F0F0F',
  915: '#101010',
  920: '#0E0E0E',
  925: '#121212',
  930: '#0C0C0C',
  940: '#0B0B0B',
  950: '#0A0A0A'
}

export const success = '#237C3C'
export const warning = '#DCBB13'
export const warningBannerBackground = '#211C14'
export const warningBannerBorder = 'rgba(245, 194, 107, 0.35)'
export const gold = '#DCBB13'
export const error = '#C13939'
export const softGreen = '#A7FFAF4F'
export const mainGreen = '#A7FFAF'
export const softRed = '#FF71714F'
export const mainRed = '#FF7171'
export const invalidRed = '#FF6B6B'
export const softWhite = '#767676'
export const softBarGreen = '#547B58'
export const barGreen = '#0E5D0C'
export const softBarRed = '#7B4E4E'
export const barRed = '#7B0B0B'
export const barGray = '#2C2C2C'
export const mutedGreen = '#6F9A74'
export const mutedCyan = '#6A9AAA'
export const mutedRed = '#A56B6B'

// Backend connection, following Sparrow: green is the user's own Bitcoin Core,
// blue a server they confirmed is private, yellow a public server. The muted
// shade means the server is set but not currently connected.
export const serverNode = '#3EE65A'
export const serverNodeMuted = '#2E5A35'
export const serverPrivate = '#4AA3FF'
export const serverPrivateMuted = '#2D4866'
export const serverPublic = '#DCBB13'
export const serverPublicMuted = '#6B5D1C'

// Time zone map: zones alternate between two tones, and the zones of the
// user's locations light up, home brightest.
export const timeZoneMap = {
  landHighlight: '#575757',
  landHome: '#8C8C8C',
  landTones: ['#2A2A2A', '#323232'],
  night: 'rgba(0,0,0,0.5)',
  oceanHighlight: '#191919',
  oceanHome: '#222222',
  oceanTones: ['#0D0D0D', '#111111']
}
