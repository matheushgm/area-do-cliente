// Logo de um software ligado ao cliente, no lugar de um ícone genérico. Os SVGs ficam em public/logos/.
const LOGOS = {
  vertatask: '/vertatask-simbolo.png',
  clickup: '/logos/clickup.svg',
  gchat: '/logos/google-chat.svg',
  meta: '/dash-teste/vendor/logos/meta.svg',
  google: '/dash-teste/vendor/logos/google-ads.svg',
  looker: '/logos/looker-studio.svg',
  drive: '/logos/google-drive.svg',
  instagram: '/logos/instagram.svg',
}

export default function LogoApp({ app, className = 'w-4 h-4' }) {
  return <img src={LOGOS[app]} alt="" className={`${className} shrink-0 object-contain`} />
}
