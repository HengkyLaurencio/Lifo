import { Component, type ReactNode } from "react"
import { LABELS, type Widget } from "../settings"
import { Agenda, Habits } from "./agenda"
import { Clock, Greeting, Message, Quote } from "./basics"
import { Links } from "./links"
import { Note } from "./note"
import { Search } from "./search"
import { Todo } from "./todo"
import { WeatherWidget } from "./weather"

/** One broken widget leaves the rest of the page intact. */
class Guard extends Component<{ label: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    return this.state.failed ? <p className="text-sm">{this.props.label} can&apos;t be shown.</p> : this.props.children
  }
}

function pick(w: Widget) {
  switch (w.type) {
    case "clock":
      return <Clock w={w} />
    case "greeting":
      return <Greeting w={w} />
    case "todo":
      return <Todo w={w} />
    case "note":
      return <Note w={w} />
    case "agenda":
      return <Agenda w={w} />
    case "habits":
      return <Habits w={w} />
    case "search":
      return <Search w={w} />
    case "links":
      return <Links w={w} />
    case "weather":
      return <WeatherWidget w={w} />
    case "quote":
      return <Quote w={w} />
    case "message":
      return <Message w={w} />
  }
}

export const WidgetView = ({ widget }: { widget: Widget }) => <Guard label={LABELS[widget.type]}>{pick(widget)}</Guard>
