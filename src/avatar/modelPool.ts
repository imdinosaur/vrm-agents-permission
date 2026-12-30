/** 一個角色離開時要呼叫；多呼叫幾次也沒關係。 */
type Leave = () => void;

/**
 * 同一個模型的角色共用的東西，例如身體。第一個角色載入時做好，後來的直接用；
 * 最後一個離開時才放掉，之後又有角色來就重新做。
 */
export class ModelPool<T extends { dispose(): void }> {
  private contents: T | null = null;
  private users = 0;
  private lastTurn: Promise<unknown> = Promise.resolve();

  /** 還沒有角色做好時是 null。 */
  get shared(): T | null {
    return this.contents;
  }

  /** 第一個角色做好之後，留給大家用。 */
  keep(contents: T): T {
    this.contents = contents;
    return contents;
  }

  /**
   * 載入一個角色。一次只載一個，後來的才用得到前一個做好的東西。
   * 一呼叫就算有人在用：還在排隊或載入時，別人離開也不會放掉。載入失敗會自動離開。
   */
  load<R>(create: (leave: Leave) => Promise<R>): Promise<R> {
    const leave = this.join();
    const start = () => create(leave);
    const turn = this.lastTurn.then(start, start).catch((error: unknown) => {
      leave();
      throw error;
    });
    this.lastTurn = turn;
    return turn;
  }

  private join(): Leave {
    let present = true;
    this.users++;
    return () => {
      if (!present) return;
      present = false;
      this.users--;
      if (this.users > 0) return;
      this.contents?.dispose();
      this.contents = null;
    };
  }
}
