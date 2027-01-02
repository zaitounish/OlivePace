import { Floating } from "../../../desktop/mac/floating";
import { type Display, type TimerCommand, type TimerView } from "./companion-window";

type Props = {
  view: TimerView;
  display: Display;
  change: (value: Display) => void;
  action: (value: TimerCommand) => void;
  close: () => void;
};

export function FloatingFace({ view, display, change, action, close }: Props) {
  return <Floating view={view} display={display} change={change} act={action} companion={{ close }} />;
}

export function positionPanel(panel: HTMLElement, left: number, top: number) {
  panel.style.left = Math.max(0, Math.min(left, window.innerWidth - panel.offsetWidth)) + "px";
  panel.style.top = Math.max(0, Math.min(top, window.innerHeight - panel.offsetHeight)) + "px";
}
