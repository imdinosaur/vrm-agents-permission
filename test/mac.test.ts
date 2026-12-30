import type { App, BrowserWindow } from 'electron';
import { expect, it, vi } from 'vitest';
import { hideFromDock, macLooks, showOverFullScreen } from '../electron/mac';

/** 照順序做完三件事，回傳呼叫了什麼。 */
function prepare(mac: boolean) {
  const setActivationPolicy = vi.fn();
  const setVisibleOnAllWorkspaces = vi.fn();
  hideFromDock({ setActivationPolicy } as unknown as App, mac);
  showOverFullScreen({ setVisibleOnAllWorkspaces } as unknown as BrowserWindow, mac);
  return { looks: macLooks(mac), setActivationPolicy, setVisibleOnAllWorkspaces };
}

it('在 Mac 上：點角色不搶焦點、蓋得過全螢幕的視窗、不出現在 Dock', () => {
  const { looks, setActivationPolicy, setVisibleOnAllWorkspaces } = prepare(true);
  expect(looks).toEqual({ type: 'panel', acceptFirstMouse: true });
  expect(setActivationPolicy).toHaveBeenCalledWith('accessory');
  expect(setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, expect.objectContaining({ visibleOnFullScreen: true }));
});

it('在其他系統上什麼都不做；那些功能只有 Mac 才有，呼叫會出錯', () => {
  const { looks, setActivationPolicy, setVisibleOnAllWorkspaces } = prepare(false);
  expect(looks).toEqual({});
  expect(setActivationPolicy).not.toHaveBeenCalled();
  expect(setVisibleOnAllWorkspaces).not.toHaveBeenCalled();
});
