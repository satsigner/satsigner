export type TimeZoneCity = {
  id: string
  name: string
  country: string
  timeZone: string
  lat: number
  lon: number
}

// Places offered by the world clock search, each pinned to its IANA zone.
// Any other IANA zone can still be added by name.
export const TIME_ZONE_CITIES: TimeZoneCity[] = [
  {
    country: 'Nigeria',
    id: 'abuja',
    lat: 9.08,
    lon: 7.4,
    name: 'Abuja',
    timeZone: 'Africa/Lagos'
  },
  {
    country: 'Ghana',
    id: 'accra',
    lat: 5.6,
    lon: -0.19,
    name: 'Accra',
    timeZone: 'Africa/Accra'
  },
  {
    country: 'Ethiopia',
    id: 'addis-ababa',
    lat: 9.03,
    lon: 38.74,
    name: 'Addis Ababa',
    timeZone: 'Africa/Addis_Ababa'
  },
  {
    country: 'Australia',
    id: 'adelaide',
    lat: -34.93,
    lon: 138.6,
    name: 'Adelaide',
    timeZone: 'Australia/Adelaide'
  },
  {
    country: 'United States',
    id: 'anchorage',
    lat: 61.22,
    lon: -149.9,
    name: 'Anchorage',
    timeZone: 'America/Anchorage'
  },
  {
    country: 'Kazakhstan',
    id: 'almaty',
    lat: 43.24,
    lon: 76.89,
    name: 'Almaty',
    timeZone: 'Asia/Almaty'
  },
  {
    country: 'Netherlands',
    id: 'amsterdam',
    lat: 52.37,
    lon: 4.9,
    name: 'Amsterdam',
    timeZone: 'Europe/Amsterdam'
  },
  {
    country: 'Greece',
    id: 'athens',
    lat: 37.98,
    lon: 23.73,
    name: 'Athens',
    timeZone: 'Europe/Athens'
  },
  {
    country: 'United States',
    id: 'atlanta',
    lat: 33.75,
    lon: -84.39,
    name: 'Atlanta',
    timeZone: 'America/New_York'
  },
  {
    country: 'New Zealand',
    id: 'auckland',
    lat: -36.85,
    lon: 174.76,
    name: 'Auckland',
    timeZone: 'Pacific/Auckland'
  },
  {
    country: 'United States',
    id: 'austin',
    lat: 30.27,
    lon: -97.74,
    name: 'Austin',
    timeZone: 'America/Chicago'
  },
  {
    country: 'Iraq',
    id: 'baghdad',
    lat: 33.31,
    lon: 44.37,
    name: 'Baghdad',
    timeZone: 'Asia/Baghdad'
  },
  {
    country: 'Thailand',
    id: 'bangkok',
    lat: 13.76,
    lon: 100.5,
    name: 'Bangkok',
    timeZone: 'Asia/Bangkok'
  },
  {
    country: 'Spain',
    id: 'barcelona',
    lat: 41.39,
    lon: 2.17,
    name: 'Barcelona',
    timeZone: 'Europe/Madrid'
  },
  {
    country: 'China',
    id: 'beijing',
    lat: 39.9,
    lon: 116.41,
    name: 'Beijing',
    timeZone: 'Asia/Shanghai'
  },
  {
    country: 'Serbia',
    id: 'belgrade',
    lat: 44.79,
    lon: 20.45,
    name: 'Belgrade',
    timeZone: 'Europe/Belgrade'
  },
  {
    country: 'India',
    id: 'bengaluru',
    lat: 12.97,
    lon: 77.59,
    name: 'Bengaluru',
    timeZone: 'Asia/Kolkata'
  },
  {
    country: 'Germany',
    id: 'berlin',
    lat: 52.52,
    lon: 13.4,
    name: 'Berlin',
    timeZone: 'Europe/Berlin'
  },
  {
    country: 'Colombia',
    id: 'bogota',
    lat: 4.71,
    lon: -74.07,
    name: 'Bogotá',
    timeZone: 'America/Bogota'
  },
  {
    country: 'Brazil',
    id: 'brasilia',
    lat: -15.79,
    lon: -47.88,
    name: 'Brasília',
    timeZone: 'America/Sao_Paulo'
  },
  {
    country: 'Australia',
    id: 'brisbane',
    lat: -27.47,
    lon: 153.03,
    name: 'Brisbane',
    timeZone: 'Australia/Brisbane'
  },
  {
    country: 'Belgium',
    id: 'brussels',
    lat: 50.85,
    lon: 4.35,
    name: 'Brussels',
    timeZone: 'Europe/Brussels'
  },
  {
    country: 'Romania',
    id: 'bucharest',
    lat: 44.43,
    lon: 26.1,
    name: 'Bucharest',
    timeZone: 'Europe/Bucharest'
  },
  {
    country: 'Hungary',
    id: 'budapest',
    lat: 47.5,
    lon: 19.04,
    name: 'Budapest',
    timeZone: 'Europe/Budapest'
  },
  {
    country: 'Argentina',
    id: 'buenos-aires',
    lat: -34.6,
    lon: -58.38,
    name: 'Buenos Aires',
    timeZone: 'America/Argentina/Buenos_Aires'
  },
  {
    country: 'Egypt',
    id: 'cairo',
    lat: 30.04,
    lon: 31.24,
    name: 'Cairo',
    timeZone: 'Africa/Cairo'
  },
  {
    country: 'Canada',
    id: 'calgary',
    lat: 51.05,
    lon: -114.07,
    name: 'Calgary',
    timeZone: 'America/Edmonton'
  },
  {
    country: 'South Africa',
    id: 'cape-town',
    lat: -33.92,
    lon: 18.42,
    name: 'Cape Town',
    timeZone: 'Africa/Johannesburg'
  },
  {
    country: 'Venezuela',
    id: 'caracas',
    lat: 10.48,
    lon: -66.9,
    name: 'Caracas',
    timeZone: 'America/Caracas'
  },
  {
    country: 'Morocco',
    id: 'casablanca',
    lat: 33.57,
    lon: -7.59,
    name: 'Casablanca',
    timeZone: 'Africa/Casablanca'
  },
  {
    country: 'New Zealand',
    id: 'chatham',
    lat: -43.95,
    lon: -176.56,
    name: 'Chatham Islands',
    timeZone: 'Pacific/Chatham'
  },
  {
    country: 'United States',
    id: 'chicago',
    lat: 41.88,
    lon: -87.63,
    name: 'Chicago',
    timeZone: 'America/Chicago'
  },
  {
    country: 'Sri Lanka',
    id: 'colombo',
    lat: 6.93,
    lon: 79.86,
    name: 'Colombo',
    timeZone: 'Asia/Colombo'
  },
  {
    country: 'Denmark',
    id: 'copenhagen',
    lat: 55.68,
    lon: 12.57,
    name: 'Copenhagen',
    timeZone: 'Europe/Copenhagen'
  },
  {
    country: 'Senegal',
    id: 'dakar',
    lat: 14.72,
    lon: -17.47,
    name: 'Dakar',
    timeZone: 'Africa/Dakar'
  },
  {
    country: 'United States',
    id: 'dallas',
    lat: 32.78,
    lon: -96.8,
    name: 'Dallas',
    timeZone: 'America/Chicago'
  },
  {
    country: 'Tanzania',
    id: 'dar-es-salaam',
    lat: -6.79,
    lon: 39.21,
    name: 'Dar es Salaam',
    timeZone: 'Africa/Dar_es_Salaam'
  },
  {
    country: 'Australia',
    id: 'darwin',
    lat: -12.46,
    lon: 130.84,
    name: 'Darwin',
    timeZone: 'Australia/Darwin'
  },
  {
    country: 'India',
    id: 'delhi',
    lat: 28.61,
    lon: 77.21,
    name: 'Delhi',
    timeZone: 'Asia/Kolkata'
  },
  {
    country: 'United States',
    id: 'denver',
    lat: 39.74,
    lon: -104.99,
    name: 'Denver',
    timeZone: 'America/Denver'
  },
  {
    country: 'Bangladesh',
    id: 'dhaka',
    lat: 23.81,
    lon: 90.41,
    name: 'Dhaka',
    timeZone: 'Asia/Dhaka'
  },
  {
    country: 'Qatar',
    id: 'doha',
    lat: 25.29,
    lon: 51.53,
    name: 'Doha',
    timeZone: 'Asia/Qatar'
  },
  {
    country: 'United Arab Emirates',
    id: 'dubai',
    lat: 25.2,
    lon: 55.27,
    name: 'Dubai',
    timeZone: 'Asia/Dubai'
  },
  {
    country: 'Ireland',
    id: 'dublin',
    lat: 53.35,
    lon: -6.26,
    name: 'Dublin',
    timeZone: 'Europe/Dublin'
  },
  {
    country: 'El Salvador',
    id: 'san-salvador',
    lat: 13.69,
    lon: -89.22,
    name: 'San Salvador',
    timeZone: 'America/El_Salvador'
  },
  {
    country: 'Finland',
    id: 'helsinki',
    lat: 60.17,
    lon: 24.94,
    name: 'Helsinki',
    timeZone: 'Europe/Helsinki'
  },
  {
    country: 'Vietnam',
    id: 'ho-chi-minh-city',
    lat: 10.82,
    lon: 106.63,
    name: 'Ho Chi Minh City',
    timeZone: 'Asia/Ho_Chi_Minh'
  },
  {
    country: 'Hong Kong',
    id: 'hong-kong',
    lat: 22.32,
    lon: 114.17,
    name: 'Hong Kong',
    timeZone: 'Asia/Hong_Kong'
  },
  {
    country: 'United States',
    id: 'honolulu',
    lat: 21.31,
    lon: -157.86,
    name: 'Honolulu',
    timeZone: 'Pacific/Honolulu'
  },
  {
    country: 'United States',
    id: 'houston',
    lat: 29.76,
    lon: -95.37,
    name: 'Houston',
    timeZone: 'America/Chicago'
  },
  {
    country: 'Turkey',
    id: 'istanbul',
    lat: 41.01,
    lon: 28.98,
    name: 'Istanbul',
    timeZone: 'Europe/Istanbul'
  },
  {
    country: 'Indonesia',
    id: 'jakarta',
    lat: -6.2,
    lon: 106.85,
    name: 'Jakarta',
    timeZone: 'Asia/Jakarta'
  },
  {
    country: 'Israel',
    id: 'jerusalem',
    lat: 31.77,
    lon: 35.21,
    name: 'Jerusalem',
    timeZone: 'Asia/Jerusalem'
  },
  {
    country: 'South Africa',
    id: 'johannesburg',
    lat: -26.2,
    lon: 28.05,
    name: 'Johannesburg',
    timeZone: 'Africa/Johannesburg'
  },
  {
    country: 'Afghanistan',
    id: 'kabul',
    lat: 34.56,
    lon: 69.21,
    name: 'Kabul',
    timeZone: 'Asia/Kabul'
  },
  {
    country: 'Pakistan',
    id: 'karachi',
    lat: 24.86,
    lon: 67,
    name: 'Karachi',
    timeZone: 'Asia/Karachi'
  },
  {
    country: 'Nepal',
    id: 'kathmandu',
    lat: 27.72,
    lon: 85.32,
    name: 'Kathmandu',
    timeZone: 'Asia/Kathmandu'
  },
  {
    country: 'Ukraine',
    id: 'kyiv',
    lat: 50.45,
    lon: 30.52,
    name: 'Kyiv',
    timeZone: 'Europe/Kiev'
  },
  {
    country: 'DR Congo',
    id: 'kinshasa',
    lat: -4.44,
    lon: 15.27,
    name: 'Kinshasa',
    timeZone: 'Africa/Kinshasa'
  },
  {
    country: 'Kiribati',
    id: 'kiritimati',
    lat: 1.87,
    lon: -157.4,
    name: 'Kiritimati',
    timeZone: 'Pacific/Kiritimati'
  },
  {
    country: 'India',
    id: 'kolkata',
    lat: 22.57,
    lon: 88.36,
    name: 'Kolkata',
    timeZone: 'Asia/Kolkata'
  },
  {
    country: 'Malaysia',
    id: 'kuala-lumpur',
    lat: 3.14,
    lon: 101.69,
    name: 'Kuala Lumpur',
    timeZone: 'Asia/Kuala_Lumpur'
  },
  {
    country: 'Nigeria',
    id: 'lagos',
    lat: 6.52,
    lon: 3.38,
    name: 'Lagos',
    timeZone: 'Africa/Lagos'
  },
  {
    country: 'United States',
    id: 'las-vegas',
    lat: 36.17,
    lon: -115.14,
    name: 'Las Vegas',
    timeZone: 'America/Los_Angeles'
  },
  {
    country: 'Peru',
    id: 'lima',
    lat: -12.05,
    lon: -77.04,
    name: 'Lima',
    timeZone: 'America/Lima'
  },
  {
    country: 'Portugal',
    id: 'lisbon',
    lat: 38.72,
    lon: -9.14,
    name: 'Lisbon',
    timeZone: 'Europe/Lisbon'
  },
  {
    country: 'United Kingdom',
    id: 'london',
    lat: 51.51,
    lon: -0.13,
    name: 'London',
    timeZone: 'Europe/London'
  },
  {
    country: 'United States',
    id: 'los-angeles',
    lat: 34.05,
    lon: -118.24,
    name: 'Los Angeles',
    timeZone: 'America/Los_Angeles'
  },
  {
    country: 'Switzerland',
    id: 'lugano',
    lat: 46,
    lon: 8.95,
    name: 'Lugano',
    timeZone: 'Europe/Zurich'
  },
  {
    country: 'Spain',
    id: 'madrid',
    lat: 40.42,
    lon: -3.7,
    name: 'Madrid',
    timeZone: 'Europe/Madrid'
  },
  {
    country: 'Portugal',
    id: 'madeira',
    lat: 32.65,
    lon: -16.91,
    name: 'Madeira',
    timeZone: 'Atlantic/Madeira'
  },
  {
    country: 'Philippines',
    id: 'manila',
    lat: 14.6,
    lon: 120.98,
    name: 'Manila',
    timeZone: 'Asia/Manila'
  },
  {
    country: 'Australia',
    id: 'melbourne',
    lat: -37.81,
    lon: 144.96,
    name: 'Melbourne',
    timeZone: 'Australia/Melbourne'
  },
  {
    country: 'Mexico',
    id: 'mexico-city',
    lat: 19.43,
    lon: -99.13,
    name: 'Mexico City',
    timeZone: 'America/Mexico_City'
  },
  {
    country: 'United States',
    id: 'miami',
    lat: 25.76,
    lon: -80.19,
    name: 'Miami',
    timeZone: 'America/New_York'
  },
  {
    country: 'Italy',
    id: 'milan',
    lat: 45.46,
    lon: 9.19,
    name: 'Milan',
    timeZone: 'Europe/Rome'
  },
  {
    country: 'Uruguay',
    id: 'montevideo',
    lat: -34.9,
    lon: -56.16,
    name: 'Montevideo',
    timeZone: 'America/Montevideo'
  },
  {
    country: 'Canada',
    id: 'montreal',
    lat: 45.5,
    lon: -73.57,
    name: 'Montreal',
    timeZone: 'America/Toronto'
  },
  {
    country: 'Russia',
    id: 'moscow',
    lat: 55.76,
    lon: 37.62,
    name: 'Moscow',
    timeZone: 'Europe/Moscow'
  },
  {
    country: 'India',
    id: 'mumbai',
    lat: 19.08,
    lon: 72.88,
    name: 'Mumbai',
    timeZone: 'Asia/Kolkata'
  },
  {
    country: 'Kenya',
    id: 'nairobi',
    lat: -1.29,
    lon: 36.82,
    name: 'Nairobi',
    timeZone: 'Africa/Nairobi'
  },
  {
    country: 'United States',
    id: 'new-york',
    lat: 40.71,
    lon: -74.01,
    name: 'New York',
    timeZone: 'America/New_York'
  },
  {
    country: 'Greenland',
    id: 'nuuk',
    lat: 64.18,
    lon: -51.72,
    name: 'Nuuk',
    timeZone: 'America/Godthab'
  },
  {
    country: 'Norway',
    id: 'oslo',
    lat: 59.91,
    lon: 10.75,
    name: 'Oslo',
    timeZone: 'Europe/Oslo'
  },
  {
    country: 'France',
    id: 'paris',
    lat: 48.86,
    lon: 2.35,
    name: 'Paris',
    timeZone: 'Europe/Paris'
  },
  {
    country: 'Australia',
    id: 'perth',
    lat: -31.95,
    lon: 115.86,
    name: 'Perth',
    timeZone: 'Australia/Perth'
  },
  {
    country: 'United States',
    id: 'phoenix',
    lat: 33.45,
    lon: -112.07,
    name: 'Phoenix',
    timeZone: 'America/Phoenix'
  },
  {
    country: 'Czechia',
    id: 'prague',
    lat: 50.08,
    lon: 14.44,
    name: 'Prague',
    timeZone: 'Europe/Prague'
  },
  {
    country: 'Iceland',
    id: 'reykjavik',
    lat: 64.15,
    lon: -21.94,
    name: 'Reykjavík',
    timeZone: 'Atlantic/Reykjavik'
  },
  {
    country: 'Brazil',
    id: 'rio-de-janeiro',
    lat: -22.91,
    lon: -43.17,
    name: 'Rio de Janeiro',
    timeZone: 'America/Sao_Paulo'
  },
  {
    country: 'Saudi Arabia',
    id: 'riyadh',
    lat: 24.71,
    lon: 46.68,
    name: 'Riyadh',
    timeZone: 'Asia/Riyadh'
  },
  {
    country: 'Italy',
    id: 'rome',
    lat: 41.9,
    lon: 12.5,
    name: 'Rome',
    timeZone: 'Europe/Rome'
  },
  {
    country: 'United States',
    id: 'san-francisco',
    lat: 37.77,
    lon: -122.42,
    name: 'San Francisco',
    timeZone: 'America/Los_Angeles'
  },
  {
    country: 'Chile',
    id: 'santiago',
    lat: -33.45,
    lon: -70.67,
    name: 'Santiago',
    timeZone: 'America/Santiago'
  },
  {
    country: 'Brazil',
    id: 'sao-paulo',
    lat: -23.55,
    lon: -46.63,
    name: 'São Paulo',
    timeZone: 'America/Sao_Paulo'
  },
  {
    country: 'United States',
    id: 'seattle',
    lat: 47.61,
    lon: -122.33,
    name: 'Seattle',
    timeZone: 'America/Los_Angeles'
  },
  {
    country: 'South Korea',
    id: 'seoul',
    lat: 37.57,
    lon: 126.98,
    name: 'Seoul',
    timeZone: 'Asia/Seoul'
  },
  {
    country: 'China',
    id: 'shanghai',
    lat: 31.23,
    lon: 121.47,
    name: 'Shanghai',
    timeZone: 'Asia/Shanghai'
  },
  {
    country: 'Singapore',
    id: 'singapore',
    lat: 1.35,
    lon: 103.82,
    name: 'Singapore',
    timeZone: 'Asia/Singapore'
  },
  {
    country: 'Canada',
    id: 'st-johns',
    lat: 47.56,
    lon: -52.71,
    name: "St. John's",
    timeZone: 'America/St_Johns'
  },
  {
    country: 'Sweden',
    id: 'stockholm',
    lat: 59.33,
    lon: 18.07,
    name: 'Stockholm',
    timeZone: 'Europe/Stockholm'
  },
  {
    country: 'Australia',
    id: 'sydney',
    lat: -33.87,
    lon: 151.21,
    name: 'Sydney',
    timeZone: 'Australia/Sydney'
  },
  {
    country: 'Taiwan',
    id: 'taipei',
    lat: 25.03,
    lon: 121.57,
    name: 'Taipei',
    timeZone: 'Asia/Taipei'
  },
  {
    country: 'Estonia',
    id: 'tallinn',
    lat: 59.44,
    lon: 24.75,
    name: 'Tallinn',
    timeZone: 'Europe/Tallinn'
  },
  {
    country: 'Uzbekistan',
    id: 'tashkent',
    lat: 41.3,
    lon: 69.24,
    name: 'Tashkent',
    timeZone: 'Asia/Tashkent'
  },
  {
    country: 'Georgia',
    id: 'tbilisi',
    lat: 41.72,
    lon: 44.79,
    name: 'Tbilisi',
    timeZone: 'Asia/Tbilisi'
  },
  {
    country: 'Iran',
    id: 'tehran',
    lat: 35.69,
    lon: 51.39,
    name: 'Tehran',
    timeZone: 'Asia/Tehran'
  },
  {
    country: 'Israel',
    id: 'tel-aviv',
    lat: 32.09,
    lon: 34.78,
    name: 'Tel Aviv',
    timeZone: 'Asia/Jerusalem'
  },
  {
    country: 'Japan',
    id: 'tokyo',
    lat: 35.68,
    lon: 139.69,
    name: 'Tokyo',
    timeZone: 'Asia/Tokyo'
  },
  {
    country: 'Tonga',
    id: 'nukualofa',
    lat: -21.14,
    lon: -175.2,
    name: "Nuku'alofa",
    timeZone: 'Pacific/Tongatapu'
  },
  {
    country: 'Canada',
    id: 'toronto',
    lat: 43.65,
    lon: -79.38,
    name: 'Toronto',
    timeZone: 'America/Toronto'
  },
  {
    country: 'Mongolia',
    id: 'ulaanbaatar',
    lat: 47.89,
    lon: 106.91,
    name: 'Ulaanbaatar',
    timeZone: 'Asia/Ulaanbaatar'
  },
  {
    country: 'Canada',
    id: 'vancouver',
    lat: 49.28,
    lon: -123.12,
    name: 'Vancouver',
    timeZone: 'America/Vancouver'
  },
  {
    country: 'Austria',
    id: 'vienna',
    lat: 48.21,
    lon: 16.37,
    name: 'Vienna',
    timeZone: 'Europe/Vienna'
  },
  {
    country: 'Russia',
    id: 'vladivostok',
    lat: 43.12,
    lon: 131.89,
    name: 'Vladivostok',
    timeZone: 'Asia/Vladivostok'
  },
  {
    country: 'Poland',
    id: 'warsaw',
    lat: 52.23,
    lon: 21.01,
    name: 'Warsaw',
    timeZone: 'Europe/Warsaw'
  },
  {
    country: 'United States',
    id: 'washington',
    lat: 38.91,
    lon: -77.04,
    name: 'Washington, D.C.',
    timeZone: 'America/New_York'
  },
  {
    country: 'New Zealand',
    id: 'wellington',
    lat: -41.29,
    lon: 174.78,
    name: 'Wellington',
    timeZone: 'Pacific/Auckland'
  },
  {
    country: 'Myanmar',
    id: 'yangon',
    lat: 16.84,
    lon: 96.17,
    name: 'Yangon',
    timeZone: 'Asia/Yangon'
  },
  {
    country: 'Russia',
    id: 'yekaterinburg',
    lat: 56.84,
    lon: 60.61,
    name: 'Yekaterinburg',
    timeZone: 'Asia/Yekaterinburg'
  },
  {
    country: 'Switzerland',
    id: 'zurich',
    lat: 47.38,
    lon: 8.54,
    name: 'Zurich',
    timeZone: 'Europe/Zurich'
  }
]
