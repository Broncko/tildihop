// Platzhalter "Tilda im Flugzeug" (3D, aus Primitiven). Die ausgearbeitete Figur folgt in #11;
// bis dahin zeigt diese Version Flugzeug und Pilotin grob, mit drehendem Propeller und Posen.
// Maße: Rumpf ca. 3,2 lang, Spannweite 3,4; Nase zeigt nach −z.

export const tildaPlane = {
  id: 'tilda-plane',
  name: 'Tilda im Flugzeug',
  render: '3d',

  build(THREE) {
    const mat = (color) => new THREE.MeshLambertMaterial({ color });
    const red = mat(0xe53935);
    const white = mat(0xf5f5f5);
    const dark = mat(0x37474f);
    const skin = mat(0xffd7b5);
    const hair = mat(0xf2c94c);

    const g = new THREE.Group();
    const add = (geo, m, x, y, z) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      g.add(mesh);
      return mesh;
    };

    const body = add(new THREE.CylinderGeometry(0.45, 0.25, 3.2, 10), red, 0, 0, 0);
    body.rotation.x = -Math.PI / 2; // dickes Ende vorn (−z)
    add(new THREE.BoxGeometry(3.4, 0.12, 0.8), white, 0, -0.05, -0.3); // Flügel
    add(new THREE.BoxGeometry(1.3, 0.08, 0.45), white, 0, 0.05, 1.4); // Höhenleitwerk
    add(new THREE.BoxGeometry(0.08, 0.6, 0.5), red, 0, 0.35, 1.4); // Seitenleitwerk

    const prop = new THREE.Group();
    prop.position.set(0, 0, -1.68);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.35, 8), dark);
    spinner.rotation.x = -Math.PI / 2;
    prop.add(spinner, new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.05), dark));
    g.add(prop);

    // Pilotin: Kopf, Haare, Zopf nach hinten
    add(new THREE.SphereGeometry(0.28, 10, 8), skin, 0, 0.62, 0.1);
    add(new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 0.66, 0.12);
    add(new THREE.SphereGeometry(0.13, 8, 6), hair, 0, 0.55, 0.45);

    g.userData.prop = prop;
    return g;
  },

  poses: {
    fly(g, s) {
      g.rotation.set(0, 0, -s.roll);
      g.userData.prop.rotation.z = s.t * 40;
    },
    crash(g, s) {
      g.rotation.set(Math.sin(s.t * 23) * 0.15, 0, -s.roll + Math.sin(s.t * 31) * 0.35);
      g.userData.prop.rotation.z = s.t * 6;
    },
    celebrate(g, s) {
      g.rotation.set(0, 0, -s.roll + Math.sin(s.t * 22) * 0.3);
      g.userData.prop.rotation.z = s.t * 50;
    },
  },
};
