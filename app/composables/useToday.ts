/** The day it is in Brussels: the same on the server and in the browser, also around midnight. */
export function useToday() {
  const today = useState('today', () => dayOf(new Date()))
  onMounted(() => {
    today.value = dayOf(new Date())
  })
  return today
}
