import type { HttpContext } from '@adonisjs/core/http'
import { instanceBrand } from '#services/instance_brand'

export default class ManifestController {
  show({ response }: HttpContext) {
    const { brand } = instanceBrand()
    const icon = (file: string, size: number, purpose: string) => ({
      src: `/icons/${file}`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose,
    })
    response.header('Content-Type', 'application/manifest+json; charset=utf-8')
    return response.send({
      name: brand,
      short_name: brand,
      lang: 'fr',
      id: '/',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#f7f9fc',
      theme_color: '#f7f9fc',
      icons: [
        icon('192.png', 192, 'any'),
        icon('512.png', 512, 'any'),
        icon('maskable-512.png', 512, 'maskable'),
      ],
    })
  }
}
