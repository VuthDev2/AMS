import { auth } from '@/lib/auth/server'

export default auth.middleware({
  loginUrl: '/auth/login',
  publicRoutes: [
    '/',
    '/admissions/apply',
    '/auth/login',
    '/auth/signup',
    '/auth/error',
    '/demo',
    '/kith-logo.png',
    '/kith-mark.png',
    '/api/health',
    '/api/leave-attachments',
    '/api/documents',
  ],
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
