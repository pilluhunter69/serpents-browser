import { render } from 'preact'
import { useSettings } from '../lib/hooks'
import '../base.css'
import './download.css'
import { Download } from './Download'

function Page() {
  // The settings also set the colours.
  return useSettings() && <Download />
}

render(<Page />, document.getElementById('root')!)
