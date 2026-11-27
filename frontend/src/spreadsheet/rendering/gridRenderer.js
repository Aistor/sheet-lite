import { columnIndexToLabel } from '../core/coordinates.js';
import { formatCellText } from '../core/format.js';
import { DEFAULT_STYLE, normalizeStyle } from '../core/style.js';

/** 默认网格主题。 */
export const DEFAULT_GRID_THEME = Object.freeze({
  background: '#ffffff',
  gridLine: '#e3eee6',
  headerBackground: '#f7fbf8',
  headerBorder: '#dfeee2',
  headerText: '#5f7a66',
  headerActiveText: '#073106',
  headerActiveBackground: '#e4f3e8',
  activeCellBackground: '#ffffff',
  activeBorder: '#358051',
  selectionFill: 'rgba(53, 128, 81, 0.15)',
  selectionBorder: '#358051',
  selectionGridLine: '#a9d3b7',
  cutBorder: '#073106',
  cellText: '#1f2329',
  cellBorder: '#1f2329',
  cellFontSize: 13,
  font: '12px "Segoe UI", "PingFang SC", sans-serif',
});

/**
 * Canvas 网格渲染器。
 *
 * 只读视口范围并绘制可见单元格、表头和活动单元格；不持有业务数据，
 * 不创建 DOM，也不在绘制过程中分配整行整列的结构。
 *
 * @param {object} [options] 渲染选项
 * @param {object} [options.theme] 主题覆盖
 * @returns {{ draw: Function }} 渲染器
 */
export function createGridRenderer({ theme = {} } = {}) {
  const currentTheme = { ...DEFAULT_GRID_THEME, ...theme };

  /**
   * 绘制一帧。
   *
   * @param {CanvasRenderingContext2D} ctx Canvas 2D 上下文
   * @param {object} params 绘制参数
   * @returns {{ rows: number, columns: number, labels: number, texts: number }} 绘制统计
   */
  function draw(
    ctx,
    {
      layout,
      viewport,
      scrollLeft,
      scrollTop,
      activeCell,
      selection,
      cutRange,
      getCell,
      getStyle,
      width,
      height,
    },
  ) {
    const stats = { rows: 0, columns: 0, labels: 0, texts: 0 };
    const bodyLeft = layout.headerWidth;
    const bodyTop = layout.headerHeight;
    const bodyWidth = Math.max(0, width - bodyLeft);
    const bodyHeight = Math.max(0, height - bodyTop);

    const cellX = (col) => bodyLeft + layout.columnX(col) - scrollLeft;
    const cellY = (row) => bodyTop + layout.rowY(row) - scrollTop;
    const cellWidth = (col) => layout.columnWidthOf(col);
    const cellHeight = (row) => layout.rowHeightOf(row);

    ctx.save();
    ctx.fillStyle = currentTheme.background;
    ctx.fillRect(0, 0, width, height);

    drawBody(ctx, {
      layout,
      viewport,
      selection,
      cutRange,
      activeCell,
      getStyle,
      bodyLeft,
      bodyTop,
      bodyWidth,
      bodyHeight,
      width,
      height,
      cellX,
      cellY,
      cellWidth,
      cellHeight,
      stats,
    });

    if (getCell) {
      drawCellTexts(ctx, {
        layout,
        viewport,
        getCell,
        getStyle,
        bodyLeft,
        bodyTop,
        bodyWidth,
        bodyHeight,
        cellX,
        cellY,
        cellWidth,
        cellHeight,
        stats,
      });
    }

    drawColumnHeader(ctx, {
      layout,
      viewport,
      activeCell,
      selection,
      bodyLeft,
      bodyTop,
      bodyWidth,
      width,
      cellX,
      cellWidth,
      stats,
    });
    drawRowHeader(ctx, {
      layout,
      viewport,
      activeCell,
      selection,
      bodyLeft,
      bodyTop,
      bodyHeight,
      height,
      cellY,
      cellHeight,
      stats,
    });

    ctx.restore();
    return stats;
  }

  function drawBody(ctx, params) {
    const {
      viewport,
      selection,
      cutRange,
      activeCell,
      getStyle,
      bodyLeft,
      bodyTop,
      bodyWidth,
      bodyHeight,
      width,
      height,
      cellX,
      cellY,
      cellWidth,
      cellHeight,
      stats,
    } = params;

    ctx.save();
    ctx.beginPath();
    ctx.rect(bodyLeft, bodyTop, bodyWidth, bodyHeight);
    ctx.clip();

    if (getStyle) {
      for (let row = viewport.firstRow; row <= viewport.lastRow; row += 1) {
        const rowHeight = cellHeight(row);
        if (rowHeight === 0) {
          continue;
        }
        for (let col = viewport.firstCol; col <= viewport.lastCol; col += 1) {
          const colWidth = cellWidth(col);
          if (colWidth === 0) {
            continue;
          }
          const background = getStyle(row, col)?.backgroundColor;
          if (!background) {
            continue;
          }
          ctx.fillStyle = background;
          ctx.fillRect(cellX(col), cellY(row), colWidth, rowHeight);
        }
      }
    }

    const selectionRect = selection
      ? (() => {
          if (selection.mode === 'rows') {
            const x = bodyLeft;
            const y = cellY(selection.startRow);
            return { x, y, w: width - bodyLeft, h: cellY(selection.endRow + 1) - y };
          }
          if (selection.mode === 'columns') {
            const x = cellX(selection.startCol);
            const y = bodyTop;
            return { x, y, w: cellX(selection.endCol + 1) - x, h: height - bodyTop };
          }
          if (selection.mode === 'all') {
            return { x: bodyLeft, y: bodyTop, w: bodyWidth, h: bodyHeight };
          }
          const x = cellX(selection.startCol);
          const y = cellY(selection.startRow);
          return {
            x,
            y,
            w: cellX(selection.endCol + 1) - x,
            h: cellY(selection.endRow + 1) - y,
          };
        })()
      : null;

    if (selectionRect) {
      ctx.fillStyle = currentTheme.selectionFill;
      ctx.fillRect(selectionRect.x, selectionRect.y, selectionRect.w, selectionRect.h);
    }

    if (activeCell) {
      const width0 = cellWidth(activeCell.col);
      const height0 = cellHeight(activeCell.row);
      if (width0 > 0 && height0 > 0) {
        ctx.fillStyle = currentTheme.activeCellBackground;
        ctx.fillRect(cellX(activeCell.col), cellY(activeCell.row), width0, height0);
      }
    }

    ctx.strokeStyle = currentTheme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let row = viewport.firstRow; row <= viewport.lastRow; row += 1) {
      const rowHeight = cellHeight(row);
      if (rowHeight === 0) {
        continue;
      }
      const y = cellY(row);
      if (y < bodyTop - 1 || y > height) {
        continue;
      }
      ctx.moveTo(bodyLeft, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      stats.rows += 1;
    }

    for (let col = viewport.firstCol; col <= viewport.lastCol; col += 1) {
      const colWidth = cellWidth(col);
      if (colWidth === 0) {
        continue;
      }
      const x = cellX(col);
      if (x < bodyLeft - 1 || x > width) {
        continue;
      }
      ctx.moveTo(x + 0.5, bodyTop);
      ctx.lineTo(x + 0.5, height);
      stats.columns += 1;
    }
    ctx.stroke();

    if (getStyle) {
      ctx.strokeStyle = currentTheme.cellBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let row = viewport.firstRow; row <= viewport.lastRow; row += 1) {
        const rowHeight = cellHeight(row);
        if (rowHeight === 0) {
          continue;
        }
        for (let col = viewport.firstCol; col <= viewport.lastCol; col += 1) {
          const colWidth = cellWidth(col);
          if (colWidth === 0) {
            continue;
          }
          const borders = getStyle(row, col)?.borders;
          if (!borders) {
            continue;
          }
          const x = cellX(col);
          const y = cellY(row);
          if (borders.top) {
            ctx.moveTo(x, y + 0.5);
            ctx.lineTo(x + colWidth, y + 0.5);
          }
          if (borders.bottom) {
            ctx.moveTo(x, y + rowHeight - 0.5);
            ctx.lineTo(x + colWidth, y + rowHeight - 0.5);
          }
          if (borders.left) {
            ctx.moveTo(x + 0.5, y);
            ctx.lineTo(x + 0.5, y + rowHeight);
          }
          if (borders.right) {
            ctx.moveTo(x + colWidth - 0.5, y);
            ctx.lineTo(x + colWidth - 0.5, y + rowHeight);
          }
        }
      }
      ctx.stroke();
    }

    if (selectionRect) {
      const { x, y, w: selectionWidth, h: selectionHeight } = selectionRect;
      ctx.strokeStyle = currentTheme.selectionBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, selectionWidth - 2, selectionHeight - 2);

      if (selection.mode === 'cells' || selection.mode === 'rows' || selection.mode === 'columns') {
        ctx.strokeStyle = currentTheme.selectionGridLine;
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (selection.mode !== 'columns') {
          for (let row = selection.startRow + 1; row <= selection.endRow; row += 1) {
            if (cellHeight(row) === 0) {
              continue;
            }
            const lineY = cellY(row);
            if (lineY < bodyTop || lineY > height) {
              continue;
            }
            ctx.moveTo(Math.max(x, bodyLeft), lineY + 0.5);
            ctx.lineTo(Math.min(x + selectionWidth, width), lineY + 0.5);
          }
        }
        if (selection.mode !== 'rows') {
          for (let col = selection.startCol + 1; col <= selection.endCol; col += 1) {
            if (cellWidth(col) === 0) {
              continue;
            }
            const lineX = cellX(col);
            if (lineX < bodyLeft || lineX > width) {
              continue;
            }
            ctx.moveTo(lineX + 0.5, Math.max(y, bodyTop));
            ctx.lineTo(lineX + 0.5, Math.min(y + selectionHeight, height));
          }
        }
        ctx.stroke();
      }
    }

    if (cutRange) {
      const x = cellX(cutRange.startCol);
      const y = cellY(cutRange.startRow);
      const width0 = cellX(cutRange.endCol + 1) - x;
      const height0 = cellY(cutRange.endRow + 1) - y;
      ctx.save();
      ctx.strokeStyle = currentTheme.cutBorder;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x + 1, y + 1, width0 - 2, height0 - 2);
      ctx.restore();
    }

    ctx.restore();
  }

  function fontFamilyCss(fontFamily) {
    if (!fontFamily) {
      return '"Segoe UI", "PingFang SC", sans-serif';
    }
    return `"${fontFamily}", "Segoe UI", "PingFang SC", sans-serif`;
  }

  function wrapTextLines(ctx, text, maxWidth) {
    const lines = [];
    for (const paragraph of text.split(/\r?\n/)) {
      if (paragraph === '') {
        lines.push('');
        continue;
      }
      let current = '';
      for (const char of paragraph) {
        const candidate = current + char;
        if (current !== '' && ctx.measureText(candidate).width > maxWidth) {
          lines.push(current);
          current = char;
        } else {
          current = candidate;
        }
      }
      lines.push(current);
    }
    return lines.length > 0 ? lines : [''];
  }

  function drawTextDecorations(ctx, style, lineY, textWidth, align, x) {
    if (!style.underline && !style.strike) {
      return;
    }
    const left = align === 'center' ? x - textWidth / 2 : align === 'right' ? x - textWidth : x;
    ctx.strokeStyle = style.textColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (style.underline) {
      const underlineY = lineY + style.fontSize * 0.42;
      ctx.moveTo(left, underlineY + 0.5);
      ctx.lineTo(left + textWidth, underlineY + 0.5);
    }
    if (style.strike) {
      const strikeY = lineY - style.fontSize * 0.02;
      ctx.moveTo(left, strikeY + 0.5);
      ctx.lineTo(left + textWidth, strikeY + 0.5);
    }
    ctx.stroke();
  }

  function drawCellTexts(ctx, params) {
    const {
      viewport,
      getCell,
      getStyle,
      bodyLeft,
      bodyTop,
      bodyWidth,
      bodyHeight,
      cellX,
      cellY,
      cellWidth,
      cellHeight,
      stats,
    } = params;

    ctx.save();
    ctx.beginPath();
    ctx.rect(bodyLeft, bodyTop, bodyWidth, bodyHeight);
    ctx.clip();

    for (let row = viewport.firstRow; row <= viewport.lastRow; row += 1) {
      const rowHeight = cellHeight(row);
      if (rowHeight === 0) {
        continue;
      }
      for (let col = viewport.firstCol; col <= viewport.lastCol; col += 1) {
        const colWidth = cellWidth(col);
        if (colWidth === 0) {
          continue;
        }
        const cell = getCell(row, col);
        const style = normalizeStyle(getStyle?.(row, col) ?? DEFAULT_STYLE);
        const text = formatCellText(cell, style);
        if (text === '') {
          continue;
        }
        const x = cellX(col);
        const y = cellY(row);
        const padding = 6;
        const availableWidth = Math.max(0, colWidth - padding * 2);
        if (availableWidth <= 0 || rowHeight <= 2) {
          continue;
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 1, y + 1, colWidth - 2, rowHeight - 2);
        ctx.clip();
        ctx.font = `${style.italic ? 'italic ' : ''}${style.bold ? '700 ' : ''}${
          style.fontSize
        }px ${fontFamilyCss(style.fontFamily)}`;
        ctx.fillStyle = style.textColor;
        ctx.textBaseline = 'middle';
        ctx.textAlign = style.align === 'center' ? 'center' : style.align === 'right' ? 'right' : 'left';
        const alignX =
          style.align === 'center'
            ? x + colWidth / 2
            : style.align === 'right'
              ? x + colWidth - padding
              : x + padding;

        if (style.rotation !== 0) {
          ctx.translate(x + colWidth / 2, y + rowHeight / 2);
          ctx.rotate((style.rotation * Math.PI) / 180);
          const localX =
            style.align === 'center' ? 0 : style.align === 'right' ? colWidth / 2 - padding : -colWidth / 2 + padding;
          ctx.fillText(text, localX, 0);
          drawTextDecorations(
            ctx,
            style,
            0,
            ctx.measureText(text).width,
            style.align,
            localX,
          );
        } else {
          const lines = style.wrapText
            ? wrapTextLines(ctx, text, availableWidth)
            : [text.replace(/\r?\n/g, ' ')];
          const lineHeight = style.fontSize * 1.25;
          const visibleHeight = Math.max(0, rowHeight - 4);
          const maxLines = Math.max(1, Math.floor(visibleHeight / lineHeight));
          const visibleLines = lines.slice(0, maxLines);
          const blockHeight = visibleLines.length * lineHeight;
          let firstBaseline;
          if (style.verticalAlign === 'top') {
            firstBaseline = y + 2 + lineHeight / 2;
          } else if (style.verticalAlign === 'bottom') {
            firstBaseline = y + rowHeight - 2 - blockHeight + lineHeight / 2;
          } else {
            firstBaseline = y + (rowHeight - blockHeight) / 2 + lineHeight / 2;
          }

          visibleLines.forEach((line, index) => {
            const lineY = firstBaseline + index * lineHeight;
            ctx.fillText(line, alignX, lineY);
            drawTextDecorations(
              ctx,
              style,
              lineY,
              ctx.measureText(line).width,
              style.align,
              alignX,
            );
          });
        }

        ctx.restore();
        stats.texts += 1;
      }
    }

    ctx.restore();
  }

  function drawColumnHeader(ctx, params) {
    const {
      layout,
      viewport,
      activeCell,
      selection,
      bodyLeft,
      bodyTop,
      bodyWidth,
      width,
      cellX,
      cellWidth,
      stats,
    } = params;

    const selectedColumns = selection
      ? selection.mode === 'columns'
        ? {
            start: Math.min(selection.anchorCol, selection.focusCol),
            end: Math.max(selection.anchorCol, selection.focusCol),
          }
        : selection.mode === 'all'
          ? { start: 0, end: layout.columnCount - 1 }
          : null
      : null;

    ctx.save();
    ctx.beginPath();
    ctx.rect(bodyLeft, 0, bodyWidth, bodyTop);
    ctx.clip();

    ctx.fillStyle = currentTheme.headerBackground;
    ctx.fillRect(bodyLeft, 0, bodyWidth, bodyTop);

    ctx.font = currentTheme.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let col = viewport.firstCol; col <= viewport.lastCol; col += 1) {
      const colWidth = cellWidth(col);
      if (colWidth === 0) {
        continue;
      }
      const x = cellX(col);
      if (x + colWidth < bodyLeft || x > width) {
        continue;
      }
      const isActive = activeCell !== null && activeCell.col === col;
      const isSelected =
        selectedColumns !== null && col >= selectedColumns.start && col <= selectedColumns.end;
      if (isActive || isSelected) {
        ctx.fillStyle = currentTheme.headerActiveBackground;
        ctx.fillRect(x, 0, colWidth, bodyTop);
      }
      ctx.strokeStyle = currentTheme.headerBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + colWidth - 0.5, 0);
      ctx.lineTo(x + colWidth - 0.5, bodyTop);
      ctx.stroke();

      ctx.fillStyle = isActive || isSelected ? currentTheme.headerActiveText : currentTheme.headerText;
      ctx.fillText(columnIndexToLabel(col), x + colWidth / 2, bodyTop / 2);
      stats.labels += 1;
    }

    ctx.strokeStyle = currentTheme.headerBorder;
    ctx.beginPath();
    ctx.moveTo(bodyLeft, bodyTop - 0.5);
    ctx.lineTo(width, bodyTop - 0.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawRowHeader(ctx, params) {
    const {
      layout,
      viewport,
      activeCell,
      selection,
      bodyLeft,
      bodyTop,
      bodyHeight,
      height,
      cellY,
      cellHeight,
      stats,
    } = params;

    const selectedRows = selection
      ? selection.mode === 'rows'
        ? {
            start: Math.min(selection.anchorRow, selection.focusRow),
            end: Math.max(selection.anchorRow, selection.focusRow),
          }
        : selection.mode === 'all'
          ? { start: 0, end: layout.rowCount - 1 }
          : null
      : null;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, bodyTop, bodyLeft, bodyHeight);
    ctx.clip();

    ctx.fillStyle = currentTheme.headerBackground;
    ctx.fillRect(0, bodyTop, bodyLeft, bodyHeight);

    ctx.font = currentTheme.font;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let row = viewport.firstRow; row <= viewport.lastRow; row += 1) {
      const rowHeight = cellHeight(row);
      if (rowHeight === 0) {
        continue;
      }
      const y = cellY(row);
      if (y + rowHeight < bodyTop || y > height) {
        continue;
      }
      const isActive = activeCell !== null && activeCell.row === row;
      const isSelected =
        selectedRows !== null && row >= selectedRows.start && row <= selectedRows.end;
      if (isActive || isSelected) {
        ctx.fillStyle = currentTheme.headerActiveBackground;
        ctx.fillRect(0, y, bodyLeft, rowHeight);
      }
      ctx.strokeStyle = currentTheme.headerBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + rowHeight - 0.5);
      ctx.lineTo(bodyLeft, y + rowHeight - 0.5);
      ctx.stroke();

      ctx.fillStyle = isActive || isSelected ? currentTheme.headerActiveText : currentTheme.headerText;
      ctx.fillText(String(row + 1), bodyLeft - 8, y + rowHeight / 2);
      stats.labels += 1;
    }

    ctx.strokeStyle = currentTheme.headerBorder;
    ctx.beginPath();
    ctx.moveTo(bodyLeft - 0.5, bodyTop);
    ctx.lineTo(bodyLeft - 0.5, height);
    ctx.stroke();
    ctx.restore();
  }

  return { draw };
}
