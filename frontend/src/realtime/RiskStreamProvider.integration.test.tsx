import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RiskStreamProvider,MAX_RECONNECT_ATTEMPTS } from "./RiskStreamProvider";
import { useRiskStream } from "./riskStreamContext";
import { STABLE_CONNECTION_RESET_MS } from "./riskStreamBackoff";

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  readonly url: string;
  closeCount = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  openFromServer() {
    this.onopen?.(new Event("open"));
  }

  closeFromServer() {
    this.onclose?.(new CloseEvent("close"));
  }

  close() {
    this.closeCount++;
    // Provider cleanup intentionally closes the transport without simulating another server close.
  }
}

function ConnectionState() {
  const stream = useRiskStream();
  return <span>{stream.connectionState}</span>;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RiskStreamProvider reconnection", () => {
  it("escalates reconnect delay during flapping and resets only after a stable connection", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><RiskStreamProvider><ConnectionState /></RiskStreamProvider></QueryClientProvider>);

    act(() => vi.advanceTimersByTime(0));
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => FakeWebSocket.instances[0].openFromServer());
    expect(screen.getByText("CONNECTED")).toBeInTheDocument();

    act(() => FakeWebSocket.instances[0].closeFromServer());
    expect(screen.getByText("RECONNECTING")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(999));
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeWebSocket.instances).toHaveLength(2);

    act(() => FakeWebSocket.instances[1].openFromServer());
    act(() => FakeWebSocket.instances[1].closeFromServer());
    act(() => vi.advanceTimersByTime(1_999));
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeWebSocket.instances).toHaveLength(3);

    act(() => FakeWebSocket.instances[2].openFromServer());
    act(() => vi.advanceTimersByTime(STABLE_CONNECTION_RESET_MS));
    act(() => FakeWebSocket.instances[2].closeFromServer());
    act(() => vi.advanceTimersByTime(999));
    expect(FakeWebSocket.instances).toHaveLength(3);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeWebSocket.instances).toHaveLength(4);
  });
});

it("ignores callbacks from disposed sockets and stops after a bounded retry budget",()=>{
  const client=new QueryClient();
  const view=render(<QueryClientProvider client={client}><RiskStreamProvider><ConnectionState/></RiskStreamProvider></QueryClientProvider>);
  act(()=>vi.advanceTimersByTime(0));
  for(let i=0;i<MAX_RECONNECT_ATTEMPTS;i++){
    act(()=>FakeWebSocket.instances.at(-1)!.closeFromServer());
    act(()=>vi.advanceTimersByTime(30000));
  }
  act(()=>FakeWebSocket.instances.at(-1)!.closeFromServer());
  expect(screen.getByText("DISCONNECTED")).toBeInTheDocument();
  act(()=>vi.advanceTimersByTime(120000));
  expect(FakeWebSocket.instances).toHaveLength(MAX_RECONNECT_ATTEMPTS+1);
  const stale=FakeWebSocket.instances.at(-1)!.onclose;
  view.unmount();
  act(()=>stale?.(new CloseEvent("close")));
  act(()=>vi.advanceTimersByTime(120000));
  expect(FakeWebSocket.instances).toHaveLength(MAX_RECONNECT_ATTEMPTS+1);
});

it("cancels discarded StrictMode startup and cleans up the one actual transport",()=>{
  const client=new QueryClient();
  const view=render(<StrictMode><QueryClientProvider client={client}><RiskStreamProvider><ConnectionState/></RiskStreamProvider></QueryClientProvider></StrictMode>);
  expect(FakeWebSocket.instances).toHaveLength(0);
  act(()=>vi.advanceTimersByTime(0));
  expect(FakeWebSocket.instances).toHaveLength(1);
  const socket=FakeWebSocket.instances[0];
  act(()=>socket.openFromServer());
  expect(screen.getByText("CONNECTED")).toBeInTheDocument();
  const stale=socket.onclose;
  view.unmount();
  expect(socket.closeCount).toBe(1);
  expect(socket.onopen).toBeNull();
  expect(socket.onmessage).toBeNull();
  expect(socket.onclose).toBeNull();
  act(()=>stale?.(new CloseEvent("close")));
  act(()=>vi.advanceTimersByTime(120000));
  expect(FakeWebSocket.instances).toHaveLength(1);
});

it("handles a synchronous WebSocket construction failure without throwing or retry storm",()=>{
  vi.stubGlobal("WebSocket",class { constructor(){throw Error("invalid configuration");} });
  const client=new QueryClient();
  render(<QueryClientProvider client={client}><RiskStreamProvider><ConnectionState/></RiskStreamProvider></QueryClientProvider>);
  act(()=>vi.advanceTimersByTime(0));
  expect(screen.getByText("DISCONNECTED")).toBeInTheDocument();
});
