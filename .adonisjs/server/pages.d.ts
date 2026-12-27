import '@adonisjs/inertia/types'

import type { VNodeProps, AllowedComponentProps, ComponentInstance } from 'vue'

type ExtractProps<T> = Omit<
  ComponentInstance<T>['$props'],
  keyof VNodeProps | keyof AllowedComponentProps
>

declare module '@adonisjs/inertia/types' {
  export interface InertiaPages {
    'admin/groups/index': ExtractProps<(typeof import('../../inertia/pages/admin/groups/index.vue'))['default']>
    'admin/groups/show': ExtractProps<(typeof import('../../inertia/pages/admin/groups/show.vue'))['default']>
    'admin/people/index': ExtractProps<(typeof import('../../inertia/pages/admin/people/index.vue'))['default']>
    'admin/people/show': ExtractProps<(typeof import('../../inertia/pages/admin/people/show.vue'))['default']>
    'auth/device_code': ExtractProps<(typeof import('../../inertia/pages/auth/device_code.vue'))['default']>
    'auth/invitation': ExtractProps<(typeof import('../../inertia/pages/auth/invitation.vue'))['default']>
    'auth/link_refused': ExtractProps<(typeof import('../../inertia/pages/auth/link_refused.vue'))['default']>
    'auth/login': ExtractProps<(typeof import('../../inertia/pages/auth/login.vue'))['default']>
    'error': ExtractProps<(typeof import('../../inertia/pages/error.vue'))['default']>
    'gifts/index': ExtractProps<(typeof import('../../inertia/pages/gifts/index.vue'))['default']>
    'gifts/show': ExtractProps<(typeof import('../../inertia/pages/gifts/show.vue'))['default']>
    'home': ExtractProps<(typeof import('../../inertia/pages/home.vue'))['default']>
    'lists/copy': ExtractProps<(typeof import('../../inertia/pages/lists/copy.vue'))['default']>
    'lists/mine': ExtractProps<(typeof import('../../inertia/pages/lists/mine.vue'))['default']>
    'lists/show': ExtractProps<(typeof import('../../inertia/pages/lists/show.vue'))['default']>
    'me/show': ExtractProps<(typeof import('../../inertia/pages/me/show.vue'))['default']>
    'notifications/index': ExtractProps<(typeof import('../../inertia/pages/notifications/index.vue'))['default']>
    'shared/show': ExtractProps<(typeof import('../../inertia/pages/shared/show.vue'))['default']>
    'surprises/show': ExtractProps<(typeof import('../../inertia/pages/surprises/show.vue'))['default']>
    'wishes/show': ExtractProps<(typeof import('../../inertia/pages/wishes/show.vue'))['default']>
  }
}
