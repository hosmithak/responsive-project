"""
Docling Document Parsing Microservice

A lightweight Flask server that wraps the Docling library to provide
structured document parsing via a REST API.

Endpoint:
    POST /parse  — accepts a multipart file upload, returns structured JSON
    GET  /health — health check
"""

import os
import sys
import json
import tempfile
import traceback
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# Lazy-load Docling to avoid slow startup on import
_converter = None

def get_converter():
    """Lazily initialize the Docling DocumentConverter."""
    global _converter
    if _converter is None:
        print("[Docling] Loading DocumentConverter... (first request may be slow)")
        from docling.document_converter import DocumentConverter
        _converter = DocumentConverter()
        print("[Docling] DocumentConverter ready.")
    return _converter


def extract_structured_data(result):
    """
    Extract sections, tables, and text_blocks from a Docling conversion result.
    
    Returns:
        dict with keys: sections, tables, text_blocks, metadata
    """
    doc = result.document
    sections = []
    tables = []
    text_blocks = []

    try:
        # Try to get markdown and parse it for structure
        md_text = doc.export_to_markdown()

        # Split by heading patterns to extract sections
        current_section = {"title": "General", "content": ""}
        for line in md_text.split("\n"):
            stripped = line.strip()
            if stripped.startswith("#"):
                # Save previous section if it has content
                if current_section["content"].strip():
                    sections.append({
                        "title": current_section["title"],
                        "content": current_section["content"].strip()
                    })
                # Start new section
                title = stripped.lstrip("#").strip()
                current_section = {"title": title or "Untitled", "content": ""}
            else:
                current_section["content"] += line + "\n"

        # Don't forget the last section
        if current_section["content"].strip():
            sections.append({
                "title": current_section["title"],
                "content": current_section["content"].strip()
            })
    except Exception as e:
        print(f"[Docling] Markdown extraction failed: {e}")

    # Try to extract tables from the document
    try:
        if hasattr(doc, 'tables') and doc.tables:
            for i, table in enumerate(doc.tables):
                table_content = ""
                if hasattr(table, 'export_to_markdown'):
                    table_content = table.export_to_markdown()
                elif hasattr(table, 'data'):
                    # Build a pipe-delimited table from data
                    if hasattr(table.data, 'headers') and hasattr(table.data, 'rows'):
                        headers = table.data.headers
                        table_content = " | ".join(str(h) for h in headers) + "\n"
                        for row in table.data.rows:
                            table_content += " | ".join(str(c) for c in row) + "\n"
                    else:
                        table_content = str(table.data)
                else:
                    table_content = str(table)

                if table_content.strip():
                    tables.append({
                        "title": f"Table {i + 1}",
                        "content": table_content.strip()
                    })
    except Exception as e:
        print(f"[Docling] Table extraction failed: {e}")

    # If no sections were found, try plain text extraction
    if not sections:
        try:
            full_text = doc.export_to_markdown() if hasattr(doc, 'export_to_markdown') else str(doc)
            if full_text and full_text.strip():
                # Split into logical blocks (~1000 chars each)
                block_size = 1000
                text = full_text.strip()
                for i in range(0, len(text), block_size):
                    block = text[i:i + block_size].strip()
                    if len(block) > 20:
                        text_blocks.append({"content": block})
        except Exception as e:
            print(f"[Docling] Text block extraction failed: {e}")

    # Build metadata
    metadata = {
        "pages": 0,
        "format": "unknown"
    }
    try:
        if hasattr(doc, 'pages'):
            metadata["pages"] = len(doc.pages) if hasattr(doc.pages, '__len__') else 0
    except:
        pass

    return {
        "sections": sections,
        "tables": tables,
        "text_blocks": text_blocks,
        "metadata": metadata
    }


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    return jsonify({"status": "ok", "service": "docling-parser"})


@app.route('/parse', methods=['POST'])
def parse_document():
    """
    Parse a document using Docling.
    
    Accepts: multipart/form-data with 'file' field
    Returns: structured JSON with sections, tables, text_blocks
    """
    if 'file' not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files['file']
    if not file.filename:
        return jsonify({"error": "Empty filename"}), 400

    # Save to temp file (Docling needs a file path)
    suffix = os.path.splitext(file.filename)[1]
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        file.save(tmp.name)
        tmp.close()

        print(f"[Docling] Parsing: {file.filename} ({suffix})")

        converter = get_converter()
        result = converter.convert(tmp.name)

        structured = extract_structured_data(result)

        print(f"[Docling] Result: {len(structured['sections'])} sections, "
              f"{len(structured['tables'])} tables, "
              f"{len(structured['text_blocks'])} text_blocks")

        # Set the format based on file extension
        ext_map = {
            '.pdf': 'pdf', '.docx': 'docx', '.doc': 'doc',
            '.xlsx': 'xlsx', '.xls': 'xls', '.pptx': 'pptx',
            '.txt': 'txt', '.csv': 'csv', '.html': 'html'
        }
        structured["metadata"]["format"] = ext_map.get(suffix.lower(), suffix.replace('.', ''))

        return jsonify(structured)

    except Exception as e:
        print(f"[Docling] Parse error: {e}")
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

    finally:
        # Clean up temp file
        try:
            os.unlink(tmp.name)
        except:
            pass


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    print(f"[Docling] Starting service on port {port}")
    app.run(host='0.0.0.0', port=port, debug=True)
