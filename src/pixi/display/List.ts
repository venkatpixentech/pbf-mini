// Lays children out in a row, column or wrapping grid. Adapted from the legacy corelib/pixiwrapper/List.ts.
import { Container, ContainerChild } from 'pixi.js';

export type ListType = 'horizontal' | 'vertical';

export type ListOptions<C extends ContainerChild = ContainerChild> = {
  elementsMargin?: number;
  children?: C[];
  padding?: number;
  vertPadding?: number;
  horPadding?: number;
  topPadding?: number;
  bottomPadding?: number;
  leftPadding?: number;
  rightPadding?: number;
  items?: C[];
};

/** Without a type, items wrap like CSS `inline-block` within the parent's width. */
export class List<C extends ContainerChild = ContainerChild> extends Container<C> {
  protected options?: { type?: ListType } & ListOptions<C>;

  view!: Container;

  protected _type!: ListType;

  override readonly children: C[] = [];

  constructor(options?: { type?: ListType } & ListOptions<C>) {
    super();

    if (options) {
      this.init(options);
    }

    options?.items?.forEach((item) => this.addChild(item));

    this.on('added', () => this.arrangeChildren());
    this.on('childAdded', () => this.arrangeChildren());
  }

  init(options?: { type?: ListType } & ListOptions<C>) {
    this.options = options;

    if (options?.type) {
      this.type = options.type;
    }

    if (options?.children) {
      options.children.forEach((child) => this.addChild(child));
    }
  }

  set type(type: ListType) {
    this._type = type;
    this.arrangeChildren();
  }

  get type(): ListType {
    return this._type;
  }

  set elementsMargin(margin: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.elementsMargin = margin;
    this.arrangeChildren();
  }

  get elementsMargin(): number {
    return this.options?.elementsMargin ?? 0;
  }

  set padding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.padding = padding;
    this.options.vertPadding = padding;
    this.options.horPadding = padding;
    this.options.leftPadding = padding;
    this.options.rightPadding = padding;
    this.options.topPadding = padding;
    this.options.bottomPadding = padding;
    this.arrangeChildren();
  }

  get padding(): number {
    return this.options?.padding ?? 0;
  }

  set vertPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.vertPadding = padding;
    this.options.topPadding = padding;
    this.options.bottomPadding = padding;
    this.arrangeChildren();
  }

  get vertPadding(): number {
    return this.options?.vertPadding ?? this.padding ?? 0;
  }

  set horPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.horPadding = padding;
    this.options.leftPadding = padding;
    this.options.rightPadding = padding;
    this.arrangeChildren();
  }

  get horPadding(): number {
    return this.options?.horPadding ?? this.padding ?? 0;
  }

  set leftPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.leftPadding = padding;
    this.arrangeChildren();
  }

  get leftPadding(): number {
    return this.options?.leftPadding ?? this.horPadding;
  }

  set rightPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.rightPadding = padding;
    this.arrangeChildren();
  }

  get rightPadding(): number {
    return this.options?.rightPadding ?? this.horPadding;
  }

  set topPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.topPadding = padding;
    this.arrangeChildren();
  }

  get topPadding(): number {
    return this.options?.topPadding ?? this.vertPadding;
  }

  set bottomPadding(padding: number) {
    if (!this.options) throw new Error('List has not been initiated!');
    this.options.bottomPadding = padding;
    this.arrangeChildren();
  }

  get bottomPadding(): number {
    return this.options?.bottomPadding ?? this.vertPadding;
  }

  public arrangeChildren() {
    let maxHeight = 0;
    let x = this.leftPadding;
    let y = this.topPadding;

    const elementsMargin = this.options?.elementsMargin ?? 0;
    let maxWidth = this.parent?.width;

    if (this.rightPadding) {
      maxWidth -= this.rightPadding;
    }

    this.children.forEach((child, id) => {
      switch (this.type) {
        case 'vertical':
          child.y = y;
          child.x = x;

          y += elementsMargin + child.height;
          break;

        case 'horizontal':
          child.x = x;
          child.y = y;

          x += elementsMargin + child.width;
          break;

        default: // bidirectional
          child.x = x;
          child.y = y;

          if (child.x + child.width > maxWidth && id > 0) {
            y += elementsMargin + maxHeight;
            x = this.leftPadding;

            child.x = x;
            child.y = y;
            maxHeight = 0;
          }

          maxHeight = Math.max(maxHeight, child.height);
          x += elementsMargin + child.width;
          break;
      }
    });
  }

  /** Removes without destroying. */
  removeItem(itemID: number) {
    const child = this.children[itemID];

    if (!child) {
      return;
    }

    this.removeChild(child);
    this.arrangeChildren();
  }
}
