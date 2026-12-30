import { useEffect, useLayoutEffect, useRef, useState } from "react";

const isAtBottom = (page: Element) => page.scrollHeight - page.scrollTop - page.clientHeight < 32;

export function useStickToBottom(active: boolean) {
  const [pinned, setPinned] = useState(true);
  const state = useRef({ pinned: true, top: 0 });

  useEffect(() => {
    const onScroll = () => {
      const page = document.documentElement;
      if (isAtBottom(page)) state.current.pinned = true;
      else if (page.scrollTop < state.current.top) state.current.pinned = false;
      state.current.top = page.scrollTop;
      setPinned(state.current.pinned);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const page = document.documentElement;
    if (!active || !state.current.pinned) return;
    if (page.scrollTop < state.current.top && !isAtBottom(page)) {
      state.current.pinned = false;
      setPinned(false);
      return;
    }
    page.scrollTop = page.scrollHeight;
    state.current.top = page.scrollTop;
  });

  return {
    pinned: pinned || !active,
    follow() {
      const page = document.documentElement;
      page.scrollTop = page.scrollHeight;
      state.current = { pinned: true, top: page.scrollTop };
      setPinned(true);
    },
  };
}
