(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, D = root.Dialogs, esc = UI.esc, money = K.formatMoney;
  var st = { q: '' };

  root.Views.items = function (el) {
    el.innerHTML = C.pageHead('Items', 'Your product list - scan a barcode while billing and the item is added automatically',
      '<button class="btn btn-primary" data-act="add">' + UI.icon('plus') + ' Add item</button><button class="btn" data-act="scan">' + UI.icon('scan') + ' Scan to add / find</button><button class="btn" data-act="csv">' + UI.icon('download') + ' Export CSV</button>') +
      '<div class="card"><div class="toolbar"><div class="search">' + UI.icon('search') + '<input type="search" id="iq" placeholder="Search by item name or barcode" value="' + esc(st.q) + '" aria-label="Search items" autocomplete="off"></div></div><div id="ires"></div></div>';

    function results() {
      var list = K.searchProducts(st.q);
      var box = el.querySelector('#ires');
      if (!list.length) {
        box.innerHTML = K.getState().products.length ? UI.empty('search', 'No item matches', 'Try a different name or barcode.')
          : UI.empty('package', 'No items yet', 'Add items here, or just scan product barcodes while creating a bill - unknown barcodes ask for a name and price once, and are remembered.',
            '<button class="btn btn-primary" data-act="add">Add item</button><a class="btn" href="#/bills/new">Create a bill and scan</a>');
        return;
      }
      box.innerHTML = '<p class="count">' + list.length + ' item' + (list.length === 1 ? '' : 's') + '</p>' + UI.table([
        { label: 'Item', cell: function (p) { return '<strong>' + esc(p.name) + '</strong>'; } },
        { label: 'Barcode', cell: function (p) { return p.barcode ? '<code>' + esc(p.barcode) + '</code>' : '<span class="muted">-</span>'; } },
        { label: 'Price', align: 'right', cell: function (p) { return esc(money(p.price)); } },
        { label: 'Actions', align: 'right', cls: 'actions', cell: function (p) { return '<div class="row-actions">' + C.iconBtn('edit', p.id, 'edit', 'Edit item') + C.iconBtn('del', p.id, 'trash', 'Delete item', ' data-danger') + '</div>'; } }
      ], list);
    }

    el.querySelector('#iq').addEventListener('input', UI.debounce(function (e) { st.q = e.target.value; results(); }, 120));
    C.actions(el, {
      add: function () { D.productForm(null); },
      edit: function (d) { D.productForm(d.id); },
      del: function (d) { D.deleteProduct(d.id); },
      csv: function () { C.exportCsv('items', K.datasets.products()); },
      scan: function () {
        root.Scanner.open({ title: 'Scan an item', hint: 'Scan a barcode to find the item or add it to your list.', doneLabel: 'Close',
          onScan: function (code, api) {
            var p = K.findProductByBarcode(code);
            api.pause();
            if (p) { api.close(); D.productForm(p.id, { title: 'Edit item - ' + p.name }); }
            else { api.close(); D.productForm(null, { barcode: code, title: 'New item - barcode ' + code }); }
          } });
      }
    });
    results();
    return { refresh: results };
  };
})(window);
