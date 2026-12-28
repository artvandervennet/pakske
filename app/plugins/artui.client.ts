// The controls are artui's custom elements, which need the DOM (HTMLElement), so they are only
// loaded in the browser. Gesso's stylesheets paint them.
import '~/components/ui/button-element'
import '~/components/ui/datepicker-element'
import '~/components/ui/nav-element'
import '~/components/ui/share-element'
import '~/components/ui/slider-element'
import '~/components/ui/toast-element'

export default defineNuxtPlugin(() => {})
