import PagesScreen from './pages/PagesScreen.tsx'
import TasksScreen from './tasks/TasksScreen.tsx'
import { isTasksHash, TASKS_HREF } from './tasks/rules.ts'
import UndoButton from './undo/UndoButton.tsx'
import { useHash } from './useHash.ts'

export default function App() {
  const hash = useHash()
  return (
    <>
      <header>
        <a href={TASKS_HREF}>All tasks</a>
        <UndoButton />
      </header>
      {isTasksHash(hash) ? <TasksScreen /> : <PagesScreen />}
    </>
  )
}
