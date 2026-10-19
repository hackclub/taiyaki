export const metadata = { title: "Shop Management" };

export default function ShopPage() {
  return (
    <main>
      <h1>Shop Management</h1>
      <p>Manage the shop&apos;s categories, the items in each category and item variants; pick a category to see its items. Admin-only.</p>

      <button type="button">Manage Categories</button>
      <button type="button">New Category</button>

      <h2>Categories</h2>
      <p>Create or edit a category with a slug, description and active / public flags, and see every category with Inactive / Hidden badges.</p>
      <button type="button">Create Category</button>
      <button type="button">Update Category</button>
      <button type="button">Cancel Edit</button>

      <h2>For each category</h2>
      <button type="button">Edit</button>
      <button type="button">Delete</button>

      <h2>Create New Item</h2>
      <p>An item has a category, name, cost in hours, max per user, regions (International, North America), image URL, description and an enable-debt option that lets users buy it without enough hours.</p>
      <button type="button">Create Item</button>
      <button type="button">Update Item</button>
      <button type="button">Cancel Edit</button>

      <h2>Items</h2>
      <p>Each item in the selected category with its image, cost, Inactive / region / max per user / Debt allowed / variant count badges and last updated date.</p>
      <button type="button">Refresh</button>

      <h2>For each item</h2>
      <button type="button">Show Variants</button>
      <button type="button">Edit</button>
      <button type="button">Deactivate</button>
      <button type="button">Delete</button>

      <h2>Variants</h2>
      <p>Options of an item (such as a size or amount), each with a name and cost in hours.</p>
      <button type="button">Add Variant</button>
      <button type="button">Add</button>
      <button type="button">Update</button>
      <button type="button">Cancel</button>

      <h2>For each variant</h2>
      <button type="button">Edit</button>
      <button type="button">Deactivate</button>
      <button type="button">Delete</button>
    </main>
  );
}
