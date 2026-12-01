import { createRouter, createWebHistory } from 'vue-router'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import AuthLayout from '@/layouts/AuthLayout.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // Auth routes (no sidebar)
    {
      path: '/login',
      component: AuthLayout,
      children: [
        { path: '', name: 'login', component: () => import('@/views/LoginView.vue') },
      ],
    },
    {
      path: '/signup',
      component: AuthLayout,
      children: [
        { path: '', name: 'signup', component: () => import('@/views/SignupView.vue') },
      ],
    },
    // Main routes (with sidebar + header)
    {
      path: '/',
      component: DefaultLayout,
      children: [
        { path: '', redirect: '/dashboard' },
        { path: 'sermons', name: 'sermonList', component: () => import('@/views/SermonListView.vue') },
        { path: 'sermons/:id', name: 'sermonDetail', component: () => import('@/views/SermonDetailView.vue') },
        { path: 'qts', name: 'qtList', component: () => import('@/views/QtListView.vue') },
        { path: 'qts/:id', name: 'qtDetail', component: () => import('@/views/QtDetailView.vue') },
        { path: 'pbs', name: 'pbsList', component: () => import('@/views/PbsListView.vue') },
        { path: 'readings', name: 'readingList', component: () => import('@/views/ReadingListView.vue') },
        { path: 'readings/:id', name: 'readingDetail', component: () => import('@/views/ReadingDetailView.vue') },
        // Placeholder routes (no view component — inline render)
        { path: 'dashboard', name: 'dashboard', component: () => import('@/views/DashboardView.vue') },
        { path: 'mypage', name: 'mypage', component: () => import('@/views/MyPageView.vue') },
        { path: 'notice', name: 'notice', component: { template: '<div class="page-header"><div class="page-title">공지사항</div><div class="page-desc">준비 중입니다.</div></div>' } },
        // System routes
        { path: 'system/users', alias: '/users', name: 'systemUsers', component: () => import('@/views/system/UserListView.vue') },
        { path: 'system/users/new', name: 'userCreate', component: () => import('@/views/system/UserCreateView.vue') },
        { path: 'system/menus', alias: '/menus', name: 'systemMenus', component: () => import('@/views/system/MenuListView.vue') },
        { path: 'system/permissions', alias: '/roles', name: 'systemPermissions', component: () => import('@/views/system/PermissionListView.vue') },
        { path: 'system/common-codes', alias: '/codes', name: 'systemCommonCodes', component: () => import('@/views/system/CommonCodeView.vue') },
        { path: 'system/batch-monitor', name: 'systemBatchMonitor', component: () => import('@/views/system/BatchMonitorView.vue') },
      ],
    },
  ],
})

import { useAuth } from '@/composables/useAuth'

router.beforeEach((to, from, next) => {
  // Local-only visual preview. This bypass is removed from production builds by the DEV check.
  if (import.meta.env.DEV && to.path === '/system/batch-monitor' && to.query.preview === 'true') {
    next()
    return
  }

  const { isSessionValid, isMenuAllowed } = useAuth()

  // Public routes: /login, /signup
  if (to.path === '/login' || to.path === '/signup') {
    next()
    return
  }

  // 세션 만료 확인 (1시간 초과 시 자동 로그아웃)
  if (!isSessionValid()) {
    next('/login')
    return
  }

  // Logged in but no menu permission → redirect to dashboard
  if (!isMenuAllowed(to.path)) {
    next('/dashboard')
    return
  }

  next()
})

export default router
