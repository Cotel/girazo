import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Data, Option, pipe } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as CardText from "../art/card-text.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import * as ActionButton from "./action-button.ts";
import { dialogById, element, pieces } from "./element.ts";

const { cases } = View.IntentSchema;

const PHONE_WIDTH = 700;

/** La carta marcada: de las ofrecidas o del mazo, por su sitio en la fila. */
type Pick = Data.TaggedEnum<{
  Offered: { readonly index: number; readonly kind: Card.Reward };
  Owned: { readonly index: number; readonly kind: Card.Kind };
}>;

const Picked = Data.taggedEnum<Pick>();

const isPicked = (maybePick: Option.Option<Pick>, pick: Pick) =>
  Option.exists(
    maybePick,
    ({ _tag, index }) => _tag === pick._tag && index === pick.index
  );

const actionFor = (
  run: Run.Run,
  maybePick: Option.Option<Pick>
): ActionButton.Action =>
  Option.match(maybePick, {
    onNone: () => ({
      intent: cases.StepsBack.make({}),
      isReady: false,
      text: "Elige una carta",
    }),
    onSome: Picked.$match({
      Offered: ({ kind }): ActionButton.Action => ({
        intent: cases.AddsCard.make({ kind }),
        isReady: true,
        text: `Añadir ${Words.names[kind]}`,
      }),
      Owned: ({ kind }): ActionButton.Action => ({
        intent: cases.RemovesCard.make({ kind }),
        isReady: Run.canRemove(run),
        text: Run.canRemove(run)
          ? `Quitar ${Words.names[kind]}`
          : "Elige una carta para añadir",
      }),
    }),
  });

/** El texto entero de la carta marcada, que en la pequeña no cabe. */
const detailOf = (kind: Card.Kind): readonly Node[] => {
  const clauses = CardText.clauses(kind, Activation.printedTerms(kind));

  const rules = Array.isReadonlyArrayEmpty(clauses)
    ? [
        element(
          "p",
          "line",
          ...pieces([
            CardText.Pieced.Sign({ glyph: "Turn" }),
            CardText.Pieced.Text({
              text: `: ${Array.join(CardText.gains[kind] ?? [], " ")}`,
            }),
          ])
        ),
      ]
    : Array.map(clauses, ({ cost, effect }) =>
        element(
          "p",
          "line",
          ...pieces([...cost, CardText.Pieced.Text({ text: effect })])
        )
      );

  const note = CardText.notes[kind];

  return [
    element("h3", "", Words.names[kind]),
    ...rules,
    ...(note === "" ? [] : [element("p", "soft", note)]),
  ];
};

/** En el móvil van tan pequeñas como en la mesa: con el texto grande. */
const printedFace = (kind: Card.Kind) =>
  CardText.face(
    kind,
    Activation.printedTerms(kind),
    globalThis.innerWidth < PHONE_WIDTH
  );

/** Entre rondas: añadir una de las ofrecidas o quitar una del mazo. */
export const make = ({
  ask,
  setTableVisible,
}: {
  ask: ActionButton.Ask;
  setTableVisible: (isVisible: boolean) => void;
}) => {
  const node = dialogById("choice");
  const confirm = ActionButton.make("primary", ask);

  const heading = element("div", "ink-panel heading");
  const offered = element("div", "offer");
  const ownedTitle = element("h3", "");
  const owned = element("div", "own");
  const detail = element("div", "detail");
  const footer = element("div", "ink-panel footer", detail, confirm.node);

  detail.setAttribute("role", "status");
  node.append(
    heading,
    element("h3", "", "Añade una carta"),
    offered,
    ownedTitle,
    owned,
    footer
  );

  // Hay que elegir para seguir: Escape no puede dejar la partida a medias.
  node.addEventListener("cancel", (event) => {
    event.preventDefault();
  });

  let buttons: readonly (readonly [Pick, HTMLButtonElement])[] = [];

  const mark = (run: Run.Run, maybePick: Option.Option<Pick>) => {
    for (const [pick, button] of buttons) {
      button.setAttribute("aria-pressed", `${isPicked(maybePick, pick)}`);
    }

    confirm.show(Option.some(actionFor(run, maybePick)));
    detail.replaceChildren(
      ...Option.match(maybePick, {
        onNone: () => [
          element(
            "p",
            "soft",
            "Elige una carta para leerla. Confirma para cambiar el mazo."
          ),
        ],
        onSome: ({ kind }) => detailOf(kind),
      })
    );
  };

  const makeCard = (run: Run.Run, pick: Pick) => {
    const isOffered = Picked.$is("Offered")(pick);

    const button = element(
      "button",
      isOffered ? "printed" : "printed stamp",
      CardArt.print(pick.kind, {
        index: pick.index,
        maybeFace: isOffered
          ? Option.some(printedFace(pick.kind))
          : Option.none(),
      })
    );

    button.type = "button";
    button.style.rotate = `${CardArt.tiltOf(pick.index)}rad`;
    button.setAttribute("aria-label", Words.names[pick.kind]);
    button.addEventListener("click", () => {
      mark(run, Option.some(pick));
    });

    return [pick, button] as const;
  };

  const fill = (run: Run.Run, offer: readonly Card.Reward[]) => {
    const { deck, number, round } = run;
    const size = deck.length;

    const toAdd = Array.map(offer, (kind, index) =>
      makeCard(run, Picked.Offered({ index, kind }))
    );

    const toRemove = Array.map(deck, (kind, index) =>
      makeCard(run, Picked.Owned({ index, kind }))
    );

    buttons = [...toAdd, ...toRemove];
    offered.replaceChildren(...Array.map(toAdd, ([, button]) => button));
    owned.replaceChildren(...Array.map(toRemove, ([, button]) => button));

    const title = element(
      "h2",
      "",
      `Ronda ${number} superada con ${Words.points(round.points)}`
    );

    title.id = "choice-title";
    title.tabIndex = -1;
    heading.replaceChildren(
      title,
      element(
        "p",
        "",
        `Ronda ${number + 1} · ${Run.goals[number] ?? 0} puntos. ${
          Run.canRemove(run)
            ? "Añade una carta o quita una."
            : "Añade una carta."
        }`
      )
    );
    ownedTitle.textContent = Run.canRemove(run)
      ? "O quita una del mazo"
      : `Tu mazo debe tener al menos ${size} cartas`;
    mark(run, Option.none());
  };

  return {
    close: () => {
      node.close();
      document.body.classList.remove("choosing");
      setTableVisible(true);
    },
    open: (run: Run.Run) => {
      pipe(
        Option.liftPredicate(run.stage, Run.StageSchema.guards.Choosing),
        Option.map(({ offer }) => {
          fill(run, offer);
          document.body.classList.add("choosing");
          setTableVisible(false);

          if (!node.open) {
            node.showModal();
          }

          // Si no, el foco cae en la primera carta y parece ya elegida.
          node.querySelector("h2")?.focus();

          node.scrollTop = 0;

          return node;
        })
      );
    },
  };
};

export type Chooser = ReturnType<typeof make>;
