import type { Sound } from '../../src/avatar/calling';
import type { Entry } from './list';
import type { Performer } from './performer';

/** 一張卡片上的人；一起演的動作有好幾個，每個人一張畫布疊在一起，和桌面上的視窗一樣。 */
export class Troupe {
  readonly entry: Entry;
  /** 放著所有畫布，放大時整個搬走。 */
  readonly element: HTMLElement;

  constructor(private readonly members: readonly Performer[]) {
    this.entry = members[0]!.entry;
    this.element = document.createElement('span');
    this.element.className = 'troupe';
    this.element.append(...members.map(({ canvas }) => canvas));
  }

  get playing(): boolean {
    return this.members[0]!.playing;
  }

  set playing(on: boolean) {
    for (const member of this.members) member.playing = on;
  }

  set trailing(on: boolean) {
    for (const member of this.members) member.trailing = on;
  }

  get seconds(): number {
    return this.members[0]!.seconds;
  }

  get sounds(): Performer['sounds'] {
    return this.members.flatMap(({ sounds }) => sounds);
  }

  /** 演一小段再畫出來；回傳該發出的聲音，每個人可能各有一個。 */
  update(delta: number): readonly Sound[] {
    return this.members.map((member) => member.update(delta)).filter((sound) => sound !== null);
  }

  seek(seconds: number): void {
    for (const member of this.members) member.seek(seconds);
  }
}
