import { ViteTerminal } from "./ViteTerminal";
import { ViteProviders } from "./ViteProviders";

export default function App() {
  return (
    <ViteProviders>
      <ViteTerminal />
    </ViteProviders>
  );
}
