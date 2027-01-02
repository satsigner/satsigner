import { Buffer } from 'node:buffer'

import { parseImageExif } from '@/utils/imageExif'

const JPEG_WITH_MAKE_HEX = [
  'ffd8', // start of image
  'ffe10022', // APP1 segment, 34 bytes long
  '457869660000', // "Exif\0\0"
  '4d4d002a00000008', // big-endian TIFF header, first IFD at offset 8
  '0001', // one IFD entry
  '010f00020000000453617400', // Make, ASCII, 4 bytes: "Sat\0"
  '00000000', // no next IFD
  'ffd9' // end of image
].join('')
const JPEG_WITH_MAKE = Buffer.from(JPEG_WITH_MAKE_HEX, 'hex')
const JPEG_DATA_URI = `data:image/jpeg;base64,${JPEG_WITH_MAKE.toString('base64')}`

describe('parseImageExif', () => {
  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockImplementation()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reads a data image URI locally', async () => {
    const exif = await parseImageExif(JPEG_DATA_URI)

    expect(exif?.make).toBe('Sat')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('fetches only the head of an http image', async () => {
    jest.mocked(global.fetch).mockResolvedValueOnce({
      arrayBuffer: () => Promise.resolve(new Uint8Array(JPEG_WITH_MAKE).buffer)
    })

    const exif = await parseImageExif('https://example.com/photo.jpg')

    expect(exif?.make).toBe('Sat')
    expect(global.fetch).toHaveBeenCalledWith('https://example.com/photo.jpg', {
      headers: { Range: 'bytes=0-131071' }
    })
  })

  it('never requests other schemes', async () => {
    const jsUrl = ['javascript', 'alert(1)'].join(':')

    await expect(parseImageExif(jsUrl)).resolves.toBeNull()
    await expect(
      parseImageExif(
        `data:text/html;base64,${JPEG_WITH_MAKE.toString('base64')}`
      )
    ).resolves.toBeNull()
    await expect(parseImageExif('file:///etc/passwd')).resolves.toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
