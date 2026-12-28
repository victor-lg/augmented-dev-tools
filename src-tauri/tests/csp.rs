//! Tests de la política de seguridad de contenido de la ventana (SPEC-CSP-001).
//!
//! Leen `src-tauri/tauri.conf.json` y el `index.html` de la compilación de
//! producción de Angular (`build.frontendDist`).

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;

use serde_json::Value;

/// Directiva → conjunto de fuentes. En CSP el orden de las fuentes no cuenta.
type Politica = BTreeMap<String, BTreeSet<String>>;

fn raiz_tauri() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn configuracion() -> Value {
    let ruta = raiz_tauri().join("tauri.conf.json");
    let texto = std::fs::read_to_string(&ruta)
        .unwrap_or_else(|e| panic!("no se puede leer {}: {e}", ruta.display()));
    serde_json::from_str(&texto).expect("tauri.conf.json no es JSON válido")
}

fn seguridad() -> Value {
    configuracion()["app"]["security"].clone()
}

/// Convierte una política de Tauri (cadena u objeto de directivas) en un mapa
/// directiva → conjunto de fuentes.
fn politica(valor: &Value) -> Politica {
    let mut mapa = Politica::new();
    match valor {
        Value::String(texto) => {
            for directiva in texto.split(';') {
                let mut partes = directiva.split_whitespace();
                if let Some(nombre) = partes.next() {
                    let previa = mapa.insert(nombre.to_string(), partes.map(String::from).collect());
                    assert!(previa.is_none(), "la directiva {nombre} está repetida");
                }
            }
        }
        Value::Object(directivas) => {
            for (nombre, fuentes) in directivas {
                let fuentes = match fuentes {
                    Value::String(texto) => texto.split_whitespace().map(String::from).collect(),
                    Value::Array(lista) => lista
                        .iter()
                        .map(|f| f.as_str().expect("fuente que no es cadena").to_string())
                        .collect(),
                    otro => panic!("fuentes de {nombre} con un formato inesperado: {otro}"),
                };
                mapa.insert(nombre.clone(), fuentes);
            }
        }
        otro => panic!("la CSP no es una cadena ni un objeto: {otro}"),
    }
    mapa
}

fn csp() -> Politica {
    politica(&seguridad()["csp"])
}

fn fuentes(p: &Politica, directiva: &str) -> BTreeSet<String> {
    p.get(directiva)
        .unwrap_or_else(|| panic!("la CSP no tiene la directiva {directiva}"))
        .clone()
}

fn conjunto(fuentes: &[&str]) -> BTreeSet<String> {
    fuentes.iter().map(|f| f.to_string()).collect()
}

const DIRECTIVAS: [&str; 11] = [
    "base-uri",
    "connect-src",
    "default-src",
    "font-src",
    "form-action",
    "frame-src",
    "img-src",
    "object-src",
    "script-src",
    "style-src",
    "worker-src",
];

const CONNECT_SRC: [&str; 4] = ["'self'", "ipc:", "http://ipc.localhost", "https://api.github.com"];

// SPEC-CSP-001/AC-01
#[test]
fn la_csp_existe_y_solo_tiene_las_directivas_de_la_spec() {
    let valor = seguridad()["csp"].clone();
    let vacia = match &valor {
        Value::String(texto) => texto.trim().is_empty(),
        Value::Object(directivas) => directivas.is_empty(),
        _ => true,
    };
    assert!(!vacia, "app.security.csp es null o está vacía: {valor}");

    let p = politica(&valor);
    assert_eq!(fuentes(&p, "default-src"), conjunto(&["'self'"]));
    assert_eq!(fuentes(&p, "object-src"), conjunto(&["'none'"]));
    assert_eq!(fuentes(&p, "frame-src"), conjunto(&["'none'"]));
    assert_eq!(fuentes(&p, "base-uri"), conjunto(&["'self'"]));
    assert_eq!(fuentes(&p, "form-action"), conjunto(&["'none'"]));

    let nombres: Vec<&str> = p.keys().map(String::as_str).collect();
    assert_eq!(nombres, DIRECTIVAS, "la CSP tiene directivas que no fija la spec");
}

// SPEC-CSP-001/AC-02
#[test]
fn script_src_solo_permite_los_ficheros_de_la_app() {
    let p = csp();
    let script = fuentes(&p, "script-src");
    assert!(script.contains(&"'self'".to_string()), "script-src sin 'self': {script:?}");

    let prohibidas = [
        "'unsafe-inline'",
        "'unsafe-eval'",
        "'wasm-unsafe-eval'",
        "'unsafe-hashes'",
        "'strict-dynamic'",
        "data:",
        "blob:",
        "http:",
        "https:",
        "*",
    ];
    for directiva in ["script-src", "default-src"] {
        for fuente in fuentes(&p, directiva) {
            assert!(
                !prohibidas.contains(&fuente.as_str()),
                "{directiva} contiene la fuente prohibida {fuente}"
            );
            // Cualquier otra fuente que no sea 'self' es un host o un esquema.
            assert_eq!(fuente, "'self'", "{directiva} contiene {fuente}, que no es 'self'");
        }
    }
}

// SPEC-CSP-001/AC-03
#[test]
fn las_demas_directivas_tienen_exactamente_sus_fuentes() {
    let p = csp();
    assert_eq!(fuentes(&p, "worker-src"), conjunto(&["'self'"]));
    assert_eq!(fuentes(&p, "style-src"), conjunto(&["'self'", "'unsafe-inline'"]));
    assert_eq!(fuentes(&p, "img-src"), conjunto(&["'self'", "data:", "blob:"]));
    assert_eq!(fuentes(&p, "connect-src"), conjunto(&CONNECT_SRC));
    assert_eq!(fuentes(&p, "font-src"), conjunto(&["'self'"]));
}

/// Si la fuente apunta al host `localhost` (no a `ipc.localhost`).
fn es_localhost(fuente: &str) -> bool {
    let sin_esquema = fuente.split_once("://").map_or(fuente, |(_, resto)| resto);
    let host = sin_esquema.split([':', '/']).next().unwrap_or("");
    host == "localhost"
}

// SPEC-CSP-001/AC-04
#[test]
fn dev_csp_solo_anade_el_servidor_de_desarrollo() {
    let p = csp();
    let dev = politica(&seguridad()["devCsp"]);

    let mut esperada = p.clone();
    esperada
        .get_mut("connect-src")
        .expect("la CSP no tiene connect-src")
        .insert("ws://localhost:4200".to_string());
    assert_eq!(dev, esperada, "devCsp no es la CSP más ws://localhost:4200 en connect-src");

    for (directiva, de_la_directiva) in &p {
        for fuente in de_la_directiva {
            assert!(!es_localhost(fuente), "la CSP compilada contiene {fuente} en {directiva}");
        }
    }
}

#[test]
fn es_localhost_distingue_el_host_del_ipc() {
    assert!(es_localhost("ws://localhost:4200"));
    assert!(es_localhost("http://localhost"));
    assert!(es_localhost("localhost:4200"));
    assert!(es_localhost("localhost"));
    assert!(!es_localhost("http://ipc.localhost"));
    assert!(!es_localhost("ipc:"));
    assert!(!es_localhost("'self'"));
}

/// Nombres de los atributos de cada etiqueta de apertura de un HTML.
fn atributos(html: &str) -> Vec<(String, String)> {
    let mut resultado = Vec::new();
    let bytes: Vec<char> = html.chars().collect();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == '<' && bytes.get(i + 1).is_some_and(|c| c.is_ascii_alphabetic()) {
            i += 1;
            let mut etiqueta = String::new();
            while i < bytes.len() && !bytes[i].is_whitespace() && bytes[i] != '>' && bytes[i] != '/' {
                etiqueta.push(bytes[i]);
                i += 1;
            }
            loop {
                while i < bytes.len() && (bytes[i].is_whitespace() || bytes[i] == '/') {
                    i += 1;
                }
                if i >= bytes.len() || bytes[i] == '>' {
                    break;
                }
                let mut nombre = String::new();
                while i < bytes.len()
                    && !bytes[i].is_whitespace()
                    && !matches!(bytes[i], '=' | '>' | '/')
                {
                    nombre.push(bytes[i]);
                    i += 1;
                }
                while i < bytes.len() && bytes[i].is_whitespace() {
                    i += 1;
                }
                if bytes.get(i) == Some(&'=') {
                    i += 1;
                    while i < bytes.len() && bytes[i].is_whitespace() {
                        i += 1;
                    }
                    match bytes.get(i) {
                        Some(&comilla @ ('"' | '\'')) => {
                            i += 1;
                            while i < bytes.len() && bytes[i] != comilla {
                                i += 1;
                            }
                            i += 1;
                        }
                        _ => {
                            while i < bytes.len() && !bytes[i].is_whitespace() && bytes[i] != '>' {
                                i += 1;
                            }
                        }
                    }
                }
                resultado.push((etiqueta.to_ascii_lowercase(), nombre.to_ascii_lowercase()));
            }
        }
        i += 1;
    }
    resultado
}

fn atributos_de_evento(html: &str) -> Vec<(String, String)> {
    atributos(html)
        .into_iter()
        .filter(|(_, nombre)| nombre.starts_with("on"))
        .collect()
}

#[test]
fn atributos_de_evento_encuentra_los_on_de_cualquier_etiqueta() {
    let html = r#"<!doctype html><html lang="es"><head>
        <link rel="stylesheet" href="styles.css" media="print" onload="this.media='all'">
        <style>a{color:red}</style></head>
        <body><img src=x OnError=alert(1) alt='a > b'><app-root></app-root>
        <script src="main.js" type="module"></script></body></html>"#;
    assert_eq!(
        atributos_de_evento(html),
        vec![
            ("link".to_string(), "onload".to_string()),
            ("img".to_string(), "onerror".to_string()),
        ]
    );
    assert!(atributos_de_evento(r#"<p data-on="x" title="onload">texto</p>"#).is_empty());
}

// SPEC-CSP-001/AC-05
#[test]
fn el_index_html_de_produccion_no_tiene_atributos_de_evento() {
    let destino = configuracion()["build"]["frontendDist"]
        .as_str()
        .expect("build.frontendDist no es una cadena")
        .to_string();
    let ruta = raiz_tauri().join(destino).join("index.html");
    let html = std::fs::read_to_string(&ruta).unwrap_or_else(|e| {
        panic!(
            "no se puede leer {} ({e}): compila antes Angular con `npm run build`",
            ruta.display()
        )
    });
    assert!(
        html.contains("<app-root"),
        "{} no parece el index.html de la app",
        ruta.display()
    );
    let eventos = atributos_de_evento(&html);
    assert!(eventos.is_empty(), "index.html tiene atributos de evento: {eventos:?}");
}

// SPEC-CSP-001/AC-09
#[test]
fn tauri_no_modifica_style_src() {
    assert_eq!(
        seguridad()["dangerousDisableAssetCspModification"],
        serde_json::json!(["style-src"])
    );
}
