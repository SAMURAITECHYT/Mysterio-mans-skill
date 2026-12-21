/** What the live picture is told (packages/preview/static/storyboard-player.html). */
export interface LiveOrder {
  seek?: number;
  play?: true;
}

/**
 * Where the viewer is in the live picture, and whether it plays. The picture says where it is as it moves, but it takes a
 * moment to load and a moment to answer: until it has answered, what the viewer asked for is what counts. Without that, a
 * press on play while the picture loads is undone by what the picture says once it has loaded.
 */
export class LivePlace {
  private at = 0;
  private moving = false;
  /** Play was pressed and the picture has not said yet that it plays. */
  private pressed = false;
  /** The viewer chose the moment, so it is not the picture's to say where it opens. */
  private chosen = false;

  get now(): { at: number; playing: boolean } {
    return { at: this.at, playing: this.moving || this.pressed };
  }

  play(): void {
    this.pressed = true;
  }

  pause(): void {
    this.pressed = this.moving = false;
  }

  move(seconds: number): void {
    this.at = seconds;
    this.chosen = true;
  }

  /** The picture says where it is. While it loads, that is only the moment it opens at. */
  heard(said: { t: number; playing: boolean }, loaded: boolean): void {
    if (!loaded) {
      if (!this.chosen) this.at = said.t;
      return;
    }
    this.at = said.t;
    this.chosen = true;
    this.moving = said.playing;
    if (said.playing) this.pressed = false;
  }

  /** What to tell a picture that has just loaded, so that it is where the viewer left it. */
  get start(): LiveOrder {
    return { ...(this.chosen && { seek: this.at }), ...(this.now.playing && { play: true as const }) };
  }
}
