import Survey from './Survey.jsx'
import Admin from './Admin.jsx'

export default function App() {
  const path = window.location.pathname
  if (path.startsWith('/admin')) return <Admin />
  return <Survey />
}
