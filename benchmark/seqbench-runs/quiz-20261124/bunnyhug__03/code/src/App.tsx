import { PageApp } from './pages/PageApp.tsx'
import { httpStore } from './pages/httpStore.ts'

export default function App() {
  return <PageApp store={httpStore} />
}
