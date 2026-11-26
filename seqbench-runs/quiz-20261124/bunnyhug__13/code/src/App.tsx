import { useEffect, useState } from 'react'
import PagesApp from './pages/PagesApp.tsx'
import TasksApp from './tasks/TasksApp.tsx'
import { isTasksHash } from './tasks/rules.ts'

// Shows the tasks view at its hash and the pages view everywhere else.
export default function App() {
  const [tasks, setTasks] = useState(() => isTasksHash(location.hash))

  useEffect(() => {
    const onHashChange = () => setTasks(isTasksHash(location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return tasks ? <TasksApp /> : <PagesApp />
}
