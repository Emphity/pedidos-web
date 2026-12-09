"use client";

import { useState } from "react";
import {
  adjustStockAction,
  saveProductAction,
  setProductAvailabilityAction,
} from "@/app/actions";
import type { AdminProduct } from "@/lib/admin";
import { formatMoney } from "@/lib/format";
import { Modal } from "@/components/staff/modal";
import { ToastProvider } from "@/components/staff/toast";
import { useRun } from "@/components/staff/use-run";
import { digitsToInt, useSubmit } from "@/components/staff/use-submit";

const LOW_STOCK = 10;

export function CartaAdmin({ products }: { products: AdminProduct[] }) {
  return (
    <ToastProvider>
      <Carta products={products} />
    </ToastProvider>
  );
}

function Carta({ products }: { products: AdminProduct[] }) {
  const { run, pending } = useRun();
  // null = cerrado, "nuevo" = alta, producto = edición
  const [editing, setEditing] = useState<AdminProduct | "nuevo" | null>(null);
  const [subtract, setSubtract] = useState<{
    product: AdminProduct;
    amount: number;
  } | null>(null);

  function addStock(p: AdminProduct, delta: number) {
    run({
      action: () => adjustStockAction(p.id, delta),
      success: {
        message: `${p.name}: ${delta > 0 ? "+" : ""}${delta} (quedan ${Math.max(0, p.stock + delta)})`,
      },
    });
  }

  function toggleVisible(p: AdminProduct) {
    const available = !p.available;
    run({
      action: () => setProductAvailabilityAction(p.id, available),
      success: {
        message: available
          ? `${p.name} vuelve a estar en la carta`
          : `${p.name} quedó oculto`,
      },
    });
  }

  const groups = [
    { title: "Comida", items: products.filter((p) => p.category === "comida") },
    { title: "Bebidas", items: products.filter((p) => p.category === "bebida") },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setEditing("nuevo")}
          className="min-h-12 rounded-xl bg-gold px-6 text-lg font-bold text-background hover:brightness-110"
        >
          Nuevo producto
        </button>
        <p className="min-w-0 flex-1 text-muted">
          Los productos no se borran porque quedan en pedidos anteriores. Para
          sacarlo de la carta, ocultalo.
        </p>
      </div>

      {products.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-6 py-12 text-center text-lg text-muted">
          Todavía no hay productos. Creá el primero con &ldquo;Nuevo
          producto&rdquo;.
        </p>
      )}

      {groups.map(
        (g) =>
          g.items.length > 0 && (
            <section key={g.title} aria-label={g.title}>
              <h2 className="mb-3 font-display text-2xl uppercase tracking-wide">
                {g.title}
              </h2>
              <ul className="grid gap-3 xl:grid-cols-2">
                {g.items.map((p) => (
                  <li key={p.id}>
                    <ProductCard
                      product={p}
                      busy={pending}
                      onEdit={() => setEditing(p)}
                      onAdd={(n) => addStock(p, n)}
                      onSubtract={(n) => setSubtract({ product: p, amount: n })}
                      onToggle={() => toggleVisible(p)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "nuevo" ? "Nuevo producto" : "Editar producto"}
      >
        {editing !== null && (
          <ProductForm
            product={editing === "nuevo" ? null : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </Modal>

      <Modal
        open={subtract !== null}
        onClose={() => setSubtract(null)}
        title="Restar stock"
      >
        {subtract && (
          <div className="flex flex-col gap-5">
            <p className="text-lg">
              Vas a restar{" "}
              <b className="font-mono tabular-nums">{subtract.amount}</b> de{" "}
              <b>{subtract.product.name}</b>. Pasa de{" "}
              <b className="font-mono tabular-nums">{subtract.product.stock}</b>{" "}
              a{" "}
              <b className="font-mono tabular-nums">
                {Math.max(0, subtract.product.stock - subtract.amount)}
              </b>
              .
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSubtract(null)}
                className="min-h-12 rounded-lg border border-line px-5 font-semibold"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  addStock(subtract.product, -subtract.amount);
                  setSubtract(null);
                }}
                className="min-h-12 rounded-lg bg-flag px-5 font-bold text-white disabled:opacity-40"
              >
                Sí, restar {subtract.amount}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function StockBadge({ stock }: { stock: number }) {
  if (stock <= 0)
    return (
      <span className="rounded-full bg-flag px-3 py-1 text-sm font-bold uppercase tracking-wide text-white">
        Agotado
      </span>
    );
  if (stock <= LOW_STOCK)
    return (
      <span className="rounded-full bg-amber-400 px-3 py-1 text-sm font-bold uppercase tracking-wide text-black">
        Queda poco
      </span>
    );
  return null;
}

function ProductCard({
  product: p,
  busy,
  onEdit,
  onAdd,
  onSubtract,
  onToggle,
}: {
  product: AdminProduct;
  busy: boolean;
  onEdit: () => void;
  onAdd: (n: number) => void;
  onSubtract: (n: number) => void;
  onToggle: () => void;
}) {
  const [custom, setCustom] = useState("");
  const amount = digitsToInt(custom);

  return (
    <article
      className={`rounded-2xl border bg-card p-4 ${
        p.available ? "border-line" : "border-line opacity-80"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl font-semibold">{p.name}</h3>
          <p className="font-mono text-muted tabular-nums">
            {formatMoney(p.price)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StockBadge stock={p.stock} />
            {!p.available && (
              <span className="rounded-full border border-line px-3 py-1 text-sm font-semibold text-muted">
                Oculto
              </span>
            )}
          </div>
        </div>
        <dl className="flex gap-5 text-right">
          <div>
            <dt className="text-sm uppercase tracking-wide text-muted">Stock</dt>
            <dd className="font-mono text-4xl font-bold tabular-nums">
              {p.stock}
            </dd>
          </div>
          {p.held > 0 && (
            <div>
              <dt className="text-sm uppercase tracking-wide text-muted">
                En carritos
              </dt>
              <dd className="font-mono text-4xl font-bold tabular-nums text-muted">
                {p.held}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-sm uppercase tracking-wide text-muted">
              Vendidos
            </dt>
            <dd className="font-mono text-4xl font-bold tabular-nums text-gold">
              {p.sold}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">Reponer</span>
        {[10, 50].map((n) => (
          <button
            key={n}
            type="button"
            disabled={busy}
            onClick={() => onAdd(n)}
            aria-label={`Sumar ${n} a ${p.name}`}
            className="min-h-12 min-w-16 rounded-lg border-2 border-gold px-4 text-lg font-bold text-gold hover:bg-gold hover:text-background disabled:opacity-40"
          >
            +{n}
          </button>
        ))}
        <input
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Otra cantidad para ${p.name}`}
          placeholder="Otra"
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))}
          className="min-h-12 w-24 rounded-lg border border-line bg-background px-3 text-center font-mono text-lg tabular-nums outline-none focus:border-gold"
        />
        <button
          type="button"
          disabled={busy || amount === 0}
          onClick={() => {
            onAdd(amount);
            setCustom("");
          }}
          className="min-h-12 rounded-lg border border-line px-4 font-semibold hover:border-gold disabled:opacity-40"
        >
          Sumar
        </button>
        <button
          type="button"
          disabled={busy || amount === 0}
          onClick={() => {
            onSubtract(amount);
            setCustom("");
          }}
          className="min-h-12 rounded-lg border border-line px-4 font-semibold text-flag hover:border-flag disabled:opacity-40"
        >
          Restar
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <button
          type="button"
          onClick={onEdit}
          className="min-h-12 rounded-lg border border-line px-4 font-semibold hover:border-gold"
        >
          Editar
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={p.available}
          onClick={onToggle}
          className={`min-h-12 rounded-lg border px-4 font-semibold disabled:opacity-40 ${
            p.available
              ? "border-emerald-400 text-emerald-300"
              : "border-line text-muted"
          }`}
        >
          {p.available ? "Visible en la carta" : "Oculto"}
        </button>
      </div>
    </article>
  );
}

// Campo de etiquetas: se escribe y Enter (o "Agregar") suma; × saca.
function ChipInput({
  label,
  hint,
  values,
  onChange,
}: {
  label: string;
  hint: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const [text, setText] = useState("");

  function add() {
    const v = text.trim();
    setText("");
    if (!v || values.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    onChange([...values, v]);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted">{hint}</span>
        <div className="flex gap-2">
          <input
            value={text}
            maxLength={30}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            className="min-h-12 min-w-0 flex-1 rounded-lg border border-line bg-background px-3 text-lg outline-none focus:border-gold"
          />
          <button
            type="button"
            onClick={add}
            disabled={!text.trim()}
            className="min-h-12 rounded-lg border border-line px-4 font-semibold hover:border-gold disabled:opacity-40"
          >
            Agregar
          </button>
        </div>
      </label>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={label}>
          {values.map((v) => (
            <li
              key={v}
              className="flex items-center gap-1 rounded-full bg-soft py-1 pl-4 pr-1"
            >
              <span>{v}</span>
              <button
                type="button"
                aria-label={`Quitar ${v}`}
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="flex size-10 items-center justify-center rounded-full text-lg text-muted hover:bg-flag hover:text-white"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProductForm({
  product,
  onClose,
}: {
  product: AdminProduct | null;
  onClose: () => void;
}) {
  const { submit, pending, error } = useSubmit();
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [category, setCategory] = useState<"comida" | "bebida">(
    product?.category ?? "comida",
  );
  const [stock, setStock] = useState(product ? String(product.stock) : "0");
  const [sort, setSort] = useState(product ? String(product.sort) : "0");
  const [available, setAvailable] = useState(product?.available ?? true);
  const [ingredients, setIngredients] = useState(product?.ingredients ?? []);
  const [extras, setExtras] = useState(product?.extras ?? []);

  const ready = name.trim().length > 0 && price !== "";

  return (
    <form
      className="flex max-h-[75vh] flex-col gap-5 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        submit(
          () =>
            saveProductAction(
              {
                name: name.trim(),
                description: description.trim(),
                price: digitsToInt(price),
                category,
                ingredients,
                extras,
                stock: digitsToInt(stock),
                available,
                sort: digitsToInt(sort),
              },
              product?.id,
            ),
          {
            success: {
              message: product
                ? `${name.trim()} guardado`
                : `${name.trim()} agregado a la carta`,
            },
            onDone: onClose,
          },
        );
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Nombre</span>
        <input
          autoFocus
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          className="min-h-12 rounded-lg border border-line bg-background px-3 text-lg outline-none focus:border-gold"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">
          Descripción <span className="font-normal text-muted">(opcional)</span>
        </span>
        <textarea
          value={description}
          maxLength={140}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-line bg-background px-3 py-2 text-lg outline-none focus:border-gold"
        />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Tipo</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["comida", "bebida"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={`min-h-12 rounded-xl border-2 px-4 text-lg font-semibold ${
                category === c
                  ? "border-gold bg-gold text-background"
                  : "border-line hover:border-gold"
              }`}
            >
              {c === "comida" ? "Comida" : "Bebida"}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Precio ($)</span>
          <input
            inputMode="numeric"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
            className="min-h-12 rounded-lg border border-line bg-background px-3 font-mono text-lg tabular-nums outline-none focus:border-gold"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Stock libre</span>
          <span className="text-sm text-muted">
            Sin contar lo que está en carritos de clientes.
          </span>
          <input
            inputMode="numeric"
            autoComplete="off"
            value={stock}
            onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))}
            className="min-h-12 rounded-lg border border-line bg-background px-3 font-mono text-lg tabular-nums outline-none focus:border-gold"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">Orden en la carta</span>
        <span className="text-sm text-muted">
          Los números más chicos salen primero.
        </span>
        <input
          inputMode="numeric"
          autoComplete="off"
          value={sort}
          onChange={(e) => setSort(e.target.value.replace(/\D/g, ""))}
          className="min-h-12 w-32 rounded-lg border border-line bg-background px-3 font-mono text-lg tabular-nums outline-none focus:border-gold"
        />
      </label>

      <ChipInput
        label="Ingredientes que se pueden sacar"
        hint="Escribí uno y apretá Enter. Ej: cebolla"
        values={ingredients}
        onChange={setIngredients}
      />
      <ChipInput
        label="Extras que se pueden agregar"
        hint="Escribí uno y apretá Enter. Ej: cheddar"
        values={extras}
        onChange={setExtras}
      />

      <button
        type="button"
        aria-pressed={available}
        onClick={() => setAvailable((v) => !v)}
        className={`min-h-12 rounded-xl border-2 px-4 text-lg font-semibold ${
          available
            ? "border-emerald-400 text-emerald-300"
            : "border-line text-muted"
        }`}
      >
        {available ? "Visible en la carta" : "Oculto (no se puede pedir)"}
      </button>

      {error && (
        <p role="alert" className="rounded-lg bg-flag/15 px-3 py-2 text-flag">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={pending || !ready}
          className="min-h-12 rounded-lg bg-gold px-6 text-lg font-bold text-background disabled:opacity-40"
        >
          {product ? "Guardar cambios" : "Crear producto"}
        </button>
      </div>
    </form>
  );
}
