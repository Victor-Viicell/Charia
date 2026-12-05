import { AppLayout } from "~/components/layout/app-layout";
import { Router } from "~/router";
import "./App.css";

function App() {
  return (
    <Router>
      {(props) => <AppLayout>{props.children}</AppLayout>}
    </Router>
  );
}

export default App;
