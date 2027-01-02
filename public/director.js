'use strict';

/* ============================================================
   QR CODE GENERATOR — inline, zero-dependency, byte mode, ECC M/Q
   Bundled from qrcode-generator (MIT), adapted to emit QR SVGs.
   ============================================================ */
//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      
  }
}(function () {
    return qrcode;
}));

function qrToSvg(text, opts={}){
  const ecl=String(opts.ecc||opts.ecl||'M').toUpperCase();
  if(ecl!=='M'&&ecl!=='Q') throw new Error('QR ECC must be M or Q');
  const cell=Number(opts.cell||opts.scale||6), quiet=opts.quiet==null?4:Number(opts.quiet);
  const qr=qrcode(0,ecl);
  qr.addData(String(text));
  qr.make();
  const n=qr.getModuleCount(), dim=(n+quiet*2)*cell;
  let path='';
  for(let r=0;r<n;r++) for(let c=0;c<n;c++) if(qr.isDark(r,c)) path+=`M${(c+quiet)*cell},${(r+quiet)*cell}h${cell}v${cell}h-${cell}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim}" height="${dim}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${dim}" height="${dim}" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}
const QR={svg:(text,opts={})=>qrToSvg(text,opts)};

/* ============================================================
   DIRECTOR STATE + HELPERS (reuses public/shared.js)
   ============================================================ */
const PC = window.PitchCast;
if (!PC) throw new Error('public/shared.js must load before the director script');

// Legacy globals backed by PitchCast's live state object (shared reassigns it on sync).
Object.defineProperty(window, 'state', { get: () => PC.state, set: v => { PC.state = v; }, configurable: true });
Object.defineProperty(window, 'presence', { get: () => PC.presence, configurable: true });
Object.defineProperty(window, 'connection', { get: () => PC.connection, configurable: true });
Object.defineProperty(window, 'remoteInitLoaded', { get: () => PC.remoteInitLoaded, configurable: true });

const IS_OBS = PC.IS_OBS, IS_PHONE = PC.IS_PHONE, IS_FILE = PC.IS_FILE, MODE = PC.MODE, SEARCH = PC.SEARCH;
const isObj = PC.isObj, hasOwn = PC.hasOwn, clamp = PC.clamp, deepMerge = PC.deepMerge;
const $ = PC.$, $$ = PC.$$, esc = PC.esc, fmtClock = PC.fmtClock, toast = PC.toast;
const defaultState = PC.defaultState, exportMatchJson = PC.exportMatchJson, importMatchJson = PC.importMatchJson;
const getTeam = PC.getTeam, abbrev = PC.abbrev, kit = PC.kit, teamColor = PC.teamColor, badge = PC.badge;
const THEME_SKINS = PC.THEME_SKINS, applySkin = PC.applySkin;
const computePenaltyStatus = PC.computePenaltyStatus;
const getLiveClockSec = PC.getLiveClockSec, computeClockSeconds = PC.computeClockSeconds, syncClockDom = PC.syncClockDom;
const sync = PC.sync;

// Canonical modern football coordinates (Attacking UP: GK bottom, ST top, LEFT = x < 50, RIGHT = x > 50)
const ROLE_COORDS = {
  GK:  [50, 89],
  LB:  [15, 72], LWB: [13, 62], LCB: [37, 76], CB: [50, 76], RCB: [63, 76], RB: [85, 72], RWB: [87, 62],
  LDM: [36, 58], DM: [50, 58], CDM: [50, 58], RDM: [64, 58],
  LCM: [32, 46], CM: [50, 46], RCM: [68, 46],
  LM:  [15, 44], RM:  [85, 44], LAM: [32, 33], AM: [50, 33], CAM: [50, 33], RAM: [68, 33],
  LW:  [17, 22], LF:  [34, 20], CF: [50, 21], ST: [50, 15], RF: [66, 20], RW: [83, 22],
};
const MULTI_X = {
  2: [37, 63], 3: [26, 50, 74], 4: [16, 39, 61, 84], 5: [12, 31, 50, 69, 88],
};
function normalizePos(pos) {
  const p = String(pos || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (p === 'DF' || p === 'DEF') return 'CB';
  if (p === 'MF' || p === 'MID') return 'CM';
  if (p === 'FW' || p === 'FWD' || p === 'ATT') return 'ST';
  if (p === 'SS') return 'CF';
  return ROLE_COORDS[p] ? p : 'CM';
}
// Formation-specific lanes for strictly central midfield roles (DM/CDM/CM/AM/CAM)
// in XI order. Without these, 4-2-3-1 / 4-3-3 central roles all land at x=50 and
// stack vertically on the center line. First two = side-by-side double pivot,
// third = advanced CAM/AM clearly ahead of them.
const CENTRAL_MID_ROLES = new Set(['DM', 'CDM', 'CM', 'AM', 'CAM']);
const CENTRAL_MID_LANES = {
  '4-2-3-1': [[36, 58], [64, 58], [50, 33], [50, 33]],
  '4-3-3':   [[50, 56], [32, 46], [68, 46], [50, 33]],
  '4-4-2':   [[37, 46], [63, 46], [36, 18], [64, 18]],
  '3-5-2':   [[36, 52], [64, 52], [50, 41], [50, 33]],
  '3-4-2-1': [[37, 52], [63, 52], [36, 31], [64, 31]],
  '4-1-4-1': [[50, 58], [36, 44], [64, 44], [50, 33]],
  '5-3-2':   [[32, 46], [50, 43], [68, 46], [50, 33]],
};
function resolveCardOverlaps(players, locked = new Set()) {
  const MIN_DX = 10, MIN_DY = 18;
  const clash = (a, b) => Math.abs(a.x - b.x) < MIN_DX && Math.abs(a.y - b.y) < MIN_DY;
  const placed = [];
  return players.map((p, i) => {
    if (locked.has(i)) { placed.push(p); return p; }
    let best = p;
    if (placed.some((q) => clash(best, q))) {
      const candidates = [
        [64, p.y], [36, p.y], [p.x - 26, p.y], [p.x + 26, p.y],
        [100 - p.x, p.y], [26, p.y], [74, p.y],
        [p.x, p.y - 25], [p.x, p.y + 25],
      ];
      for (const [cx, cy] of candidates) {
        const trial = { ...p, x: clamp(cx, 8, 92), y: clamp(cy, 10, 92) };
        if (!placed.some((q) => clash(trial, q))) { best = trial; break; }
      }
    }
    placed.push(best);
    return best;
  });
}
function resolveLineupPositions(players, formation = '') {
  const list = Array.isArray(players) ? players : [];
  const counts = {};
  const seen = {};
  list.forEach((p) => {
    const r = normalizePos(p.pos);
    counts[r] = (counts[r] || 0) + 1;
  });
  const lanes = CENTRAL_MID_LANES[formation] || CENTRAL_MID_LANES['4-2-3-1'];
  const locked = new Set();
  let centralSeen = 0;
  const resolved = list.map((p, i) => {
    if (typeof p.customX === 'number' && typeof p.customY === 'number') {
      locked.add(i);
      return { ...p, x: Math.max(8, Math.min(92, p.customX)), y: Math.max(10, Math.min(92, p.customY)) };
    }
    const r = normalizePos(p.pos);
    const base = ROLE_COORDS[r] || [50, 46];
    let x = base[0];
    let y = base[1];
    const total = counts[r] || 1;
    const idx = seen[r] || 0;
    seen[r] = idx + 1;
    if (CENTRAL_MID_ROLES.has(r)) {
      const lane = lanes[centralSeen++];
      if (lane) { x = lane[0]; y = lane[1]; }
    } else if (total > 1 && ['CB', 'CF', 'ST'].includes(r)) {
      const spread = MULTI_X[Math.min(5, total)];
      if (spread && spread[idx] !== undefined) x = spread[idx];
    }
    if (r === 'CB' && total === 3 && idx === 1) y = 79;
    return { ...p, x, y, pos: r };
  });
  return resolveCardOverlaps(resolved, locked);
}

const KIT_PATTERNS = new Set(['solid', 'stripes', 'hoops', 'halves']);
const minuteNow = () => `${Math.floor((Number(state.clockSeconds) || 0) / 60) + 1}'`;

function formationFor(side) { return String(state[side]?.formation || state.lineupFormation?.[side] || '4-3-3'); }
function patternFor(side) {
  const p = state[side]?.kitPattern || state.kitPattern?.[side] || 'solid';
  return KIT_PATTERNS.has(p) ? p : 'solid';
}
function managerName(side) { return String(state[side]?.manager || state.manager?.[side] || ''); }
// Preserve exact custom jersey numbers (e.g. "00", "0", "99", "007");
// only fall back to the caller's default when the field is truly empty.
function jerseyNum(p, fallback = '') {
  const raw = p?.num ?? p?.number;
  if (raw === '' || raw == null) return String(fallback);
  const s = String(raw).trim();
  return s === '' ? String(fallback) : s;
}
function normPlayer(p = {}, i = 0, side = 'home') {
  const num = p.num ?? p.number ?? '';
  const customX = Number(p.customX);
  const customY = Number(p.customY);
  return {
    id: p.id,
    num: num === '' || num == null ? '' : String(num).trim(),
    name: String(p.name ?? ''),
    pos: normalizePos(p.pos ?? p.position ?? ''),
    photo: String(p.photo ?? p.img ?? p.image ?? '').trim(),
    x: clamp(Number(p.x) || 50, 8, 92),
    y: clamp(Number(p.y) || 50, 10, 92),
    ...(Number.isFinite(customX) ? { customX: clamp(customX, 8, 92) } : {}),
    ...(Number.isFinite(customY) ? { customY: clamp(customY, 10, 92) } : {}),
    captain: !!p.captain,
    yellow: Math.max(0, Number(p.yellow) || 0),
    red: Math.max(0, Number(p.red) || 0),
    stats: PC.normalizePlayerStats(p.stats),
  };
}
function roster(side) {
  const s = side === 'away' ? 'away' : 'home';
  const raw = PC.validPlayerList(state[s]?.xi) ? state[s].xi
    : (PC.validPlayerList(state.lineups?.[s]) ? state.lineups[s] : PC.defaultState()[s].xi);
  return resolveLineupPositions(raw.slice(0, 11).map((p, i) => normPlayer(p, i, s)), formationFor(s));
}
function benchRoster(side) {
  const s = side === 'away' ? 'away' : 'home';
  const raw = PC.validPlayerList(state[s]?.bench) ? state[s].bench
    : (PC.validPlayerList(state.bench?.[s]) ? state.bench[s] : PC.defaultState()[s].bench);
  return raw.map((p, i) => normPlayer(p, i, s));
}
function legacyPlayer(p) { return { number: p.num, name: p.name, position: p.pos, stats: PC.normalizePlayerStats(p.stats) }; }
function rosterPatch(side, xi, bench) {
  const cleanXi = xi.slice(0, 11).map(p => ({ ...p }));
  const cleanBench = bench.map(p => ({ ...p }));
  return {
    [side]: { xi: cleanXi, bench: cleanBench, formation: formationFor(side), kitPattern: patternFor(side) },
    lineups: { [side]: cleanXi.map(legacyPlayer) },
    bench: { [side]: cleanBench.map(legacyPlayer) },
  };
}
function commitRoster(side, xi, bench) { sync.update(rosterPatch(side, xi, bench)); }
function findRosterIndex(list, ref = {}) {
  const num = String(ref?.num ?? ref?.number ?? '').trim();
  const name = String(ref?.name ?? ref ?? '').trim().toLowerCase();
  return list.findIndex(p => (num && String(p.num).trim() === num) || (name && String(p.name).trim().toLowerCase() === name));
}
function substitutionPatch(side, changes) {
  const xi = roster(side).map(p => ({ ...p }));
  const bench = benchRoster(side).map(p => ({ ...p }));
  let touched = false;
  for (const change of (changes || []).slice(0, 3)) {
    const outIndex = findRosterIndex(xi, change.out);
    const inIndex = findRosterIndex(bench, change.in);
    if (outIndex < 0 || inIndex < 0) continue;
    const outgoing = xi[outIndex], incoming = bench[inIndex];
    xi[outIndex] = {
      ...outgoing, id: outgoing.id,
      num: jerseyNum(incoming, jerseyNum(outgoing)),
      name: incoming.name || outgoing.name,
      pos: incoming.pos || outgoing.pos,
      photo: String(incoming.photo || outgoing.photo || '').trim(),
      captain: !!incoming.captain,
      yellow: Number(incoming.yellow) || 0,
      red: Number(incoming.red) || 0,
      stats: PC.normalizePlayerStats(incoming.stats),
    };
    bench[inIndex] = { ...outgoing, id: incoming.id || outgoing.id, captain: false, stats: PC.normalizePlayerStats(outgoing.stats) };
    touched = true;
  }
  return touched ? rosterPatch(side, xi, bench) : {};
}
function applySubstitution(side, changes) {
  const patch = substitutionPatch(side, changes);
  if (Object.keys(patch).length) sync.update(patch);
  return patch;
}

function overlayExiting(key) {
  const t = state.activeOverlayTriggers || {};
  return !!((state.activeOverlay?.key === key && state.activeOverlay?.exiting) || t[key]?.exiting);
}
function mediaLayer(url, cls) {
  if (!url) return '';
  if (/\.(webm|mp4)(?:\?|$)/i.test(url)) {
    return `<video class="${esc(cls)}" src="${esc(url)}" autoplay muted loop playsinline preload="auto"></video>`;
  }
  return `<img class="${esc(cls)}" src="${esc(url)}" alt="" referrerpolicy="no-referrer">`;
}
const SPONSOR_POSITIONS = ['top-right', 'bottom-left', 'bottom-right'];
function sponsorBugConfig() {
  const sb = isObj(state.eventAssets?.sponsorBug) ? state.eventAssets.sponsorBug : {};
  const scale = Number(sb.scale);
  return {
    url: String(sb.url || ''),
    position: SPONSOR_POSITIONS.includes(sb.position) ? sb.position : 'top-right',
    scale: Number.isFinite(scale) ? Math.max(40, Math.min(200, scale)) : 100,
    visible: !!sb.visible,
  };
}

function recordPenalty(side, result) {
  if(side!=='home'&&side!=='away') return false;
  const pen = penaltiesState();
  const current = computePenaltyStatus(pen);
  if (current.winner) return false;
  const outcome = (result === 'goal' || result === 'scored' || result === true) ? 'goal' : 'miss';
  const list = Array.isArray(pen[side]) ? [...pen[side]] : [];
  list.push(outcome);
  const st = computePenaltyStatus({ ...pen, [side]: list });
  const nextTurn = st.winner ? (pen.turn || 'home') : (st.hTaken <= st.aTaken ? 'home' : 'away');
  sync.update({ penalties: { ...pen, visible: true, [side]: list, turn: nextTurn } });
  return true;
}
function undoLastPenalty() {
  const pen = penaltiesState();
  const hTaken = computePenaltyStatus(pen).hTaken, aTaken = computePenaltyStatus(pen).aTaken;
  let prevSide = pen.turn === 'home' ? 'away' : 'home';
  if (hTaken !== aTaken) prevSide = hTaken > aTaken ? 'home' : 'away';
  let list = Array.isArray(pen[prevSide]) ? [...pen[prevSide]] : [];
  if (!list.length) {
    prevSide = prevSide === 'home' ? 'away' : 'home';
    list = Array.isArray(pen[prevSide]) ? [...pen[prevSide]] : [];
  }
  if (!list.length) return false;
  list.pop();
  const st = computePenaltyStatus({ ...pen, [prevSide]: list });
  const nextTurn = st.winner ? prevSide : (st.hTaken <= st.aTaken ? 'home' : 'away');
  sync.update({ penalties: { ...pen, [prevSide]: list, turn: nextTurn } });
  return true;
}
function resetPenalties() {
  const pen = penaltiesState();
  sync.update({ penalties: { ...pen, visible: !!pen.visible, home: [], away: [], turn: 'home' } });
}

function lineupViewResolved() {
  const ao = state.activeOverlays?.lineup;
  if (ao === null) return null;
  if (ao === 'compare' || ao === 'both') return 'both';
  if (ao === 'home' || ao === 'away') return ao;
  const flag = state.activeOverlayTriggers?.lineup;
  if (!flag) return null;
  const flagView = isObj(flag) && ['home', 'away', 'both', 'compare'].includes(flag.view) ? flag.view : null;
  const view = flagView || (['home', 'away', 'both'].includes(state.lineupView) ? state.lineupView : 'home');
  return view === 'compare' ? 'both' : view;
}
let showcaseTimer = null;
function startLineupShowcase(side = 'home') {
  clearInterval(showcaseTimer);
  let step = 0;
  const push = () => sync.update({ activeOverlayTriggers: { lineupShowcase: { active: true, side, step } } });
  push();
  showcaseTimer = setInterval(() => {
    step++;
    if (step > 5) { clearInterval(showcaseTimer); showcaseTimer = null; return; }
    push();
  }, 2600);
}
function stopLineupShowcase() {
  clearInterval(showcaseTimer);
  showcaseTimer = null;
  sync.update({ activeOverlayTriggers: { lineupShowcase: null } });
}
function resetLineupShowcase() { /* legacy no-op for old calls */ }
function ensureLineupShowcase() { /* legacy no-op for old calls */ }

function setActiveTab(tabName) {
  $$('.tab[data-tab]').forEach(t => {
    const on = t.dataset.tab === tabName;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.setAttribute('tabindex', on ? '0' : '-1');
  });
  $$('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === tabName));
}
window.__setTab = setActiveTab;
/* ============================================================
   DIRECTOR DECK
   ============================================================ */
function directorTemplate(){
  return `
  <header class="app-header">
    <div class="brand"><div class="brand-mark">P</div><div><div>PitchCast Pro</div><div class="brand-sub">Director deck</div></div></div>
    <span data-sync-badge="" class="sync-badge"></span>
    <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
      <span class="tiny muted" style="font-weight:800;letter-spacing:.06em;text-transform:uppercase">Tournament</span>
      <select id="tournament-select" style="min-width:170px;max-width:260px;padding:7px 10px"></select>
      <button class="btn sm" id="tournament-new-btn" title="Create a new tournament workspace">+ New</button>
      <button class="btn sm" id="tournament-manage-btn" title="Rename or delete the active tournament">⋯</button>
    </div>
    <div class="pc-update-banner hidden" id="update-banner" role="status" aria-live="polite">
      <span class="pc-update-text" id="update-banner-text"></span>
      <button class="btn sm primary" id="update-view-btn">View Release / Download</button>
      <button class="btn sm" id="update-dismiss-btn" title="Hide this update notice">Dismiss</button>
    </div>
    <div class="header-spacer"></div>
    <button class="btn sm" id="check-updates-btn" title="Check GitHub Releases for a newer PitchCast Pro version">↻ Check for updates</button>
    <button class="btn primary" id="open-pair">📱 Pair phone</button>
    <button class="btn" id="obs-open" target="_blank">🖥 Open OBS output</button>
    <button class="btn sm" id="btn-export-json" title="Download this match as a reusable template">💾 Export .json</button>
    <button class="btn sm" id="btn-import-json" title="Load a saved match template">📂 Import .json</button>
    <input type="file" id="import-json-file" accept=".json,application/json" style="display:none">
    <input type="file" id="player-photo-file" accept="image/*" style="display:none">
  </header>
  <div class="launcher-bar" id="launcher-bar">
    <div class="launcher-left">
      <div class="launcher-title">Broadcast Launcher</div>
      <div class="launcher-status"><span class="status-dot" id="server-status-dot"></span><span id="server-status-text">Server status: checking…</span></div>
    </div>
    <div class="launcher-actions">
      <button class="btn good" id="launch-obs-btn">🚀 Launch OBS Studio</button>
      <button class="btn" id="copy-obs-url-btn">📋 Copy OBS Overlay URL</button>
      <code class="launcher-url" id="obs-overlay-url">http://localhost:3000/?obs=1</code>
    </div>
  </div>
  <div class="layout">
    <div>
      <div class="director-preview" id="director-preview"></div>
      <div class="card" id="mini-preview-card">
        <div class="lb-head" style="margin-bottom:6px;align-items:center">
          <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Live Preview Monitor</strong>
          <div class="row" style="gap:8px;align-items:center">
            <label class="check tiny" style="display:inline-flex;align-items:center;gap:6px;margin:0"><input type="checkbox" id="mini-preview-toggle" checked style="margin:0"> <span>Show</span></label>
            <button class="btn sm" id="mini-preview-hide">Hide / Show</button>
          </div>
        </div>
        <div class="mini-preview-backdrop">
          <iframe id="mini-obs-preview" src="/?obs=1" style="pointer-events:none"></iframe>
        </div>
      </div>
      <div class="card">
        <div class="tabs">
          <button type="button" class="tab active" data-tab="match" onclick="window.__setTab && window.__setTab('match')">Match</button>
          <button type="button" class="tab" data-tab="events" onclick="window.__setTab && window.__setTab('events')">Events</button>
          <button type="button" class="tab" data-tab="lineups" onclick="window.__setTab && window.__setTab('lineups')">Lineups</button>
          <button type="button" class="tab" data-tab="stats" onclick="window.__setTab && window.__setTab('stats')">Stats</button>
          <button type="button" class="tab" data-tab="assets" onclick="window.__setTab && window.__setTab('assets')">Assets &amp; Custom Overlays</button>
          <a class="tab" href="/studio" style="display:inline-flex;align-items:center;text-decoration:none" title="Open the Visual CMS Studio">Visual CMS ↗</a>
          <button type="button" class="tab" data-tab="skins" onclick="window.__setTab && window.__setTab('skins')">Broadcast skins</button>
        </div>
        <section class="tab-pane active" data-pane="match">
          <div class="dir-section">
            <h3>Teams &amp; kits</h3>
            <div class="section-hint">Set the team names, colors, and badges shown on screen.</div>
            <div class="grid2">
              ${teamFields('home')}${teamFields('away')}
            </div>
          </div>

          <div class="dir-section" style="margin-bottom:0">
            <details class="dir-details" id="fixture-drawer" style="margin:0">
              <summary>📅 Matchday Queue <span class="tiny muted" id="fixture-count"></span></summary>
              <div class="tiny muted" style="margin:0 0 8px">Queue fixtures, then load the next matchup in one click. Loading resets score/clock/cards/overlays but keeps skin, sponsors, ticker, and SFX.</div>
              <div class="row wrap" style="gap:6px;align-items:center">
                <input id="fixture-new-name" placeholder="Fixture label (optional)" style="width:190px">
                <input id="fixture-new-time" placeholder="Kickoff (optional)" style="width:130px">
                <button type="button" class="btn sm primary" id="fixture-save">＋ Queue Current Match</button>
                <button type="button" class="btn sm good" id="fixture-load-next">Load Next Fixture →</button>
                <span class="tiny muted" id="fixture-status">Stored on this browser.</span>
              </div>
              <div id="fixture-list" class="team-preset-list"></div>
            </details>
          </div>

          <div class="dir-section">
            <h3>Score &amp; clock</h3>
            <div class="section-hint">Control the live score, match clock, period, and stoppage time.</div>
            <div class="grid4">
              <div class="field"><label>Home score</label><input id="score-home" type="number" min="0"></div>
              <div class="field"><label>Away score</label><input id="score-away" type="number" min="0"></div>
              <div class="field"><label>Clock (seconds)</label><input id="clock" type="number" min="0"></div>
              <div class="field"><label>Stoppage +X'</label><input id="stoppage" type="number" min="0"></div>
            </div>
            <div class="sep"></div>
            <div class="grid4">
              <div class="field"><label>Period</label><select id="period"><option>1ST</option><option>2ND</option><option>HT</option><option>FT</option><option>ET</option><option>ET1</option><option>ET2</option><option>PEN</option><option>PENS</option><option>PRE</option></select></div>
              <div class="field"><label>Clock</label><div class="row"><button class="btn good" id="clock-toggle">Start</button><button class="btn sm" id="clock-reset">Reset</button><button class="btn sm" id="match-undo-btn" title="Undo the most recent goal, card, or sub">↩ Undo Last Event</button></div></div>
              <div class="field"><label>Added Time (+1–15)</label><div class="row"><input id="added-time-input" type="number" min="1" max="15" value="1" style="max-width:72px" title="Stoppage minutes (+1 to +15)"><button class="btn sm primary" id="added-time-show">Show Board</button><button class="btn sm" id="added-time-hide">Hide</button></div></div>
              <div class="field"><label>Scorebug</label><div class="row"><button class="btn sm" id="scorebug-toggle">Toggle</button><span class="pill" id="scorebug-state">ON</span></div></div>
            </div>
            <div class="grid3" style="margin-top:10px">
              <div class="field"><label>Aggregate (2-leg)</label><label class="check"><input type="checkbox" id="agg-enabled"> Show AGG on scorebug</label></div>
              <div class="field">
                <label>First-leg scores</label>
                <div class="row" style="align-items:center;gap:8px;flex-wrap:wrap">
                  <input id="agg-home" type="number" min="0" value="0" style="max-width:90px" placeholder="Home">
                  <input id="agg-away" type="number" min="0" value="0" style="max-width:90px" placeholder="Away">
                  <span class="pill subtle" id="agg-preview" aria-live="polite" title="Live aggregate (current match + first leg)" style="font-variant-numeric:tabular-nums;white-space:nowrap">Live AGG: 0 – 0</span>
                </div>
              </div>
              <div class="field"><label>Stoppage display</label><div class="tiny muted" style="margin-top:8px">Board shows “+N MIN” beside scorebug. Clock gets a subtle accent after 45:00 / 90:00.</div></div>
            </div>
            <div class="row wrap" style="margin-top:10px;align-items:center">
              <button type="button" class="btn good" id="wrap-up-match" title="Stop the clock, mark full time, apply the result to standings, and open the match report">🏁 Wrap Up Match</button>
              <button type="button" class="btn primary" id="full-time-wrap-btn" title="Auto-sequence post-match cards every 8 seconds">🎬 Start Wrap</button>
              <span class="tiny muted" id="full-time-wrap-status"></span>
              <label class="check tiny" style="margin-left:4px" title="When wrapping up, apply this match result to the standings table automatically (with double-apply guard).">
                <input type="checkbox" id="wrap-up-auto-standings" checked>
                Update Standings automatically
              </label>
            </div>
            <div class="row wrap" style="margin-top:10px;align-items:center">
              <span class="tiny muted" style="font-weight:800;letter-spacing:.06em;text-transform:uppercase">Pre-Match Countdown</span>
              <input id="prematch-countdown-mins" type="number" min="1" max="120" step="1" value="5" style="max-width:72px" title="Minutes until kick-off">
              <span class="tiny muted">min</span>
              <button type="button" class="btn sm good" id="show-starting-soon" title="Show the full-screen Starting Soon countdown slate on OBS">Show Starting Soon</button>
              <button type="button" class="btn sm" id="hide-starting-soon" title="Hide the Starting Soon slate">Hide</button>
            </div>
          </div>

          <div class="dir-section" style="margin-bottom:0">
            <h3>Extra time &amp; penalties — one tap</h3>
            <div class="section-hint">These buttons set the period and reset the match clock. The clock stays under server control, so every screen stays in sync.</div>
            <div class="row wrap">
              <button class="btn sm" data-match-phase="ET1">1st extra time</button>
              <button class="btn sm" data-match-phase="ET2">2nd extra time</button>
              <button class="btn sm" data-match-phase="PENS">Penalty shootout</button>
              <button class="btn sm" data-match-phase="FT">Back to full time</button>
              <button type="button" class="btn sm primary" id="penalty-show" data-pen-bar-toggle>Toggle penalty board</button>
            </div>
            <div class="grid3" style="margin-top:10px">
              <div class="field"><label>Penalties — home</label><input id="pen-home" type="number" min="0" value="0"></div>
              <div class="field"><label>Penalties — away</label><input id="pen-away" type="number" min="0" value="0"></div>
              <div class="field"><label>Shootout round</label><input id="pen-round" type="number" min="1" value="1"></div>
            </div>
            <div class="row wrap" style="margin-top:8px;gap:6px">
              <button type="button" class="btn sm good" data-pen-step="home" title="Home goal">Home ✓</button>
              <button type="button" class="btn sm bad" data-pen-step="home-miss" title="Home miss">Home ✗</button>
              <button type="button" class="btn sm good" data-pen-step="away" title="Away goal">Away ✓</button>
              <button type="button" class="btn sm bad" data-pen-step="away-miss" title="Away miss">Away ✗</button>
              <button type="button" class="btn sm" data-pen-step="undo">Undo Shot</button>
              <button type="button" class="btn sm" data-pen-step="reset">Reset Shootout</button>
              <button type="button" class="btn sm primary" data-pen-bar-toggle>Show/Hide Shootout Bar</button>
              <span class="pill" id="pen-bar-state">OFF</span>
            </div>
            <div class="row wrap" style="margin-top:6px;gap:10px;align-items:center">
              <span class="tiny muted" id="pen-status">Home to kick first · Best of 5</span>
            </div>
          </div>
        </section>
        <section class="tab-pane" data-pane="events">
          <div class="dir-section">
            <div class="row wrap" style="justify-content:space-between;align-items:flex-start;gap:10px">
              <div>
                <h3 style="margin-bottom:4px">One-tap event graphics</h3>
                <div class="section-hint" style="margin:0">Tap a button to show the graphic on OBS. Goal graphics do not change the score.</div>
              </div>
              <label class="check" id="preview-take-wrap" style="margin:2px 0 0;gap:8px;padding:8px 10px;border:1px solid rgba(255,255,255,.08);border-radius:10px;background:rgba(255,255,255,.03);white-space:nowrap">
                <input type="checkbox" id="preview-take-toggle">
                <span style="font-size:12px;font-weight:700;letter-spacing:.02em">Preview → Take</span>
              </label>
            </div>
            <div id="staged-graphic-bar" style="display:none;margin:10px 0 0;padding:10px 12px;border:1px solid rgba(245,158,11,.35);background:rgba(245,158,11,.08);border-radius:12px;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap;position:sticky;top:0;z-index:5;backdrop-filter:blur(6px)">
              <div style="min-width:0">
                <div style="font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#fbbf24">Staged / Up Next</div>
                <div id="staged-graphic-label" style="font-size:13px;font-weight:700;color:#fff;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">—</div>
              </div>
              <div class="row" style="gap:8px;flex-shrink:0">
                <button type="button" class="btn sm good" id="staged-take-btn">TAKE ON AIR</button>
                <button type="button" class="btn sm" id="staged-discard-btn">Discard</button>
              </div>
            </div>
            <details class="dir-details" style="margin:0 0 10px">
              <summary>⏱️ Auto-hide timers (seconds)</summary>
              <div class="grid3" style="gap:6px;margin-top:8px">
                <div class="field"><label>Goal</label><input id="ah-goal" type="number" min="1" max="60" step="1" value="7"></div>
                <div class="field"><label>Card</label><input id="ah-card" type="number" min="1" max="60" step="1" value="5"></div>
                <div class="field"><label>Sub</label><input id="ah-sub" type="number" min="1" max="60" step="1" value="6"></div>
                <div class="field"><label>Lower Third</label><input id="ah-lowerThird" type="number" min="1" max="60" step="1" value="8"></div>
                <div class="field"><label>Wipe</label><input id="ah-wipe" type="number" min="1" max="60" step="1" value="2"></div>
              </div>
            </details>
            <div class="event-list">
              <button class="event-card goal" data-event="goal-home" data-ah="goal"><span class="emoji">⚽</span><strong>Goal</strong><small>Home / Away modal</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card card-ev" data-event="yellow-home" data-ah="card"><span class="emoji">🟨</span><strong>Yellow card</strong><small>Home / Away modal</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card card-ev" data-event="red-home" data-ah="card"><span class="emoji">🟥</span><strong>Red card</strong><small>Home / Away modal</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card sub" data-event="sub-home" data-ah="sub"><span class="emoji">🔁</span><strong>Substitution</strong><small>Single / double</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card" data-event="lower-third" data-ah="lowerThird"><span class="emoji">🎙️</span><strong>Lower third</strong><small>Player / presenter</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card card-ev" data-event="double-yellow"><span class="emoji">🟨🟥</span><strong>2nd Yellow → Red</strong><small>Dual-card reveal</small></button>
              <button class="event-card card-ev" data-event="offside"><span class="emoji">🚩</span><strong>Offside flag</strong><small>Flag sweep</small></button>
              <button class="event-card var" data-event="replay" data-ah="wipe"><span class="emoji">⏪</span><strong>Replay wipe</strong><small>Transition sweep</small><span class="event-on-air-badge">● ON AIR</span><div class="event-progress-bar"></div></button>
              <button class="event-card goal" data-event="penalties"><span class="emoji">🎯</span><strong>Penalty board</strong><small>Shootout score card</small></button>
              <button class="event-card goal" data-event="matchday"><span class="emoji">🏟️</span><strong>Matchday intro</strong><small>Full-screen slate</small></button>
              <button class="event-card" data-event="referee"><span class="emoji">📋</span><strong>Match officials</strong><small>Referee card</small></button>
              <button class="event-card sub" data-event="fixtures"><span class="emoji">📅</span><strong>Next 5 fixtures</strong><small>Fixture list</small></button>
              <button class="event-card" data-event="form"><span class="emoji">📈</span><strong>Team form</strong><small>Last 5 W/D/L</small></button>
              <button class="event-card" data-event="standings"><span class="emoji">🏆</span><strong>Table standings</strong><small>League table</small></button>
              <button class="event-card" data-event="channelbug"><span class="emoji">🔴</span><strong>Channel bug</strong><small>On / off + LIVE</small></button>
            </div>
          </div>

          <div class="dir-section">
            <details class="dir-details" id="show-graphics-drawer" style="margin:0">
              <summary>🎬 Show Graphics — Pre-Match / Post-Match</summary>
              <div class="tiny muted" style="margin:0 0 8px">Switch the scorebug to a pre-match or post-match show bug, and trigger talking points or the next-fixture teaser.</div>
              <div class="grid2" style="gap:8px">
                <div class="field"><label>Show mode (replaces scorebug)</label>
                  <select id="show-mode-select">
                    <option value="off">Off (live scorebug)</option>
                    <option value="pre">Pre-Match Show</option>
                    <option value="post">Post-Match Show</option>
                  </select>
                </div>
                <div class="field"><label>Show bug subtitle (optional)</label><input id="show-mode-subtitle" maxlength="60" placeholder="e.g. Live from the studio"></div>
              </div>
              <div class="field" style="margin-top:8px">
                <label>Talking Points Strip (up to 3 lines)</label>
                <textarea id="show-points-input" rows="3" maxlength="300" placeholder="Title race heats up&#10;Key player returns&#10;Kick-off at 20:00"></textarea>
              </div>
              <div class="row wrap" style="margin-top:8px;gap:6px">
                <button type="button" class="btn sm primary" id="show-points-show">Show Talking Points</button>
                <button type="button" class="btn sm" id="show-points-hide">Hide Points</button>
              </div>
              <div class="row wrap" style="margin-top:10px;gap:6px;align-items:center">
                <button type="button" class="btn sm primary" id="show-up-next-btn">Show Up Next</button>
                <button type="button" class="btn sm" id="show-up-next-hide">Hide Up Next</button>
                <span class="tiny muted" id="show-up-next-status"></span>
              </div>
            </details>
          </div>

          <div class="dir-section">
            <details class="dir-details" id="lt-playlist-drawer" style="margin:0">
              <summary>🎙️ Lower-Third Playlist <span class="tiny muted" id="lt-playlist-count"></span></summary>
              <div class="tiny muted" style="margin:0 0 8px">Save reusable title + subtitle graphics. Click <strong>Load</strong> to put one live on OBS instantly.</div>
              <div class="grid3" style="gap:6px">
                <div class="field"><label>Title</label><input id="lt-playlist-title" placeholder="Player / presenter name"></div>
                <div class="field"><label>Subtitle</label><input id="lt-playlist-sub" placeholder="Role or club"></div>
                <div class="field"><label>Tag (optional)</label><input id="lt-playlist-tag" placeholder="MATCHDAY"></div>
              </div>
              <div class="row wrap" style="gap:6px;margin-top:8px;align-items:center">
                <button type="button" class="btn sm primary" id="lt-playlist-add">+ Add to Playlist</button>
                <span class="tiny muted" id="lt-playlist-status">Stored on this browser.</span>
              </div>
              <div id="lt-playlist-list" class="team-preset-list"></div>
            </details>
          </div>

          <div class="dir-section">
            <div class="event-log-panel" style="margin-top:0">
              <div class="event-log-head">
                <h3 style="margin:0">Match event log <span class="tiny muted">· latest 40</span></h3>
                <div class="row" style="gap:6px">
                  <button class="btn sm" id="event-undo-btn">↶ Undo Last</button>
                  <button class="btn sm bad" id="event-log-clear-btn">Clear Log</button>
                </div>
              </div>
              <div class="section-hint" style="margin:0 0 8px">Recent on-screen events. Use Undo Last to reverse the last logged action.</div>
              <div id="event-log-list" class="event-log-list"></div>
            </div>
          </div>

          <div class="dir-section">
            <h3>Broadcast graphics suite</h3>
            <div class="section-hint">Event labels, target side, and optional broadcast text settings. Trigger graphics from One-tap event graphics above.</div>
            <div style="margin:10px 0 2px">
              <div class="tiny muted" style="margin-bottom:6px">Event language presets — one click fills all 8 event labels:</div>
              <div class="row wrap" style="gap:6px">
                ${Object.entries(PC.EVENT_LABEL_PRESETS).map(([key, preset]) => `<button type="button" class="btn sm ${key === 'en' ? 'active' : ''}" data-event-label-preset="${key}" title="${esc(preset.name)} event labels">${esc(preset.name)}</button>`).join('')}
              </div>
            </div>
            <details class="dir-details" style="margin:8px 0 10px">
              <summary>Edit event labels (Goal · Cards · Substitution · Half/Full Time · Offside · Kickoff)</summary>
              <div class="grid2" style="margin-top:8px">
                ${PC.EVENT_LABEL_KEYS.map(k => `<div class="field"><label>${esc(PC.EVENT_LABEL_PRESETS.en.labels[k])}</label><input data-event-label="${k}" value="" placeholder="${esc(PC.EVENT_LABEL_PRESETS.en.labels[k])}"></div>`).join('')}
              </div>
            </details>
            <div class="field"><label>Target side for card / offside</label><select id="bc-side"><option value="home">Home</option><option value="away">Away</option></select></div>
            <details class="dir-details" style="margin-top:12px">
              <summary>Broadcast details &amp; settings</summary>
              <div class="section-hint">Optional text used by the broadcast graphics above. You can leave these as they are during a live match.</div>
              <div class="grid2">
                <div class="field"><label>Replay label</label><input id="bc-replay-label" placeholder="REPLAY"></div>
                <div class="field"><label>Competition</label><input id="bc-competition" placeholder="Competition name"></div>
                <div class="field"><label>Venue</label><input id="bc-venue" placeholder="Emirates Stadium"></div>
                <div class="field"><label>Kick-off</label><input id="bc-kickoff" placeholder="20:00"></div>
                <div class="field"><label>Referee</label><input id="bc-referee" placeholder="Michael Oliver"></div>
                <div class="field"><label>Assistants / VAR (comma separated)</label><input id="bc-officials" placeholder="Assistant 1, Assistant 2, VAR"></div>
                <div class="field"><label>Fixtures — one per line: match | date</label><textarea id="bc-fixtures" rows="3">Home vs Away | Sat 20:00</textarea></div>
                <div class="field"><label>Form — home / away (W D L)</label><div class="grid2"><input id="bc-form-home" value="WWDWL"><input id="bc-form-away" value="WDWWW"></div></div>
                <div class="field"><label>Standings — club | P | GD | PTS</label><textarea id="bc-standings" rows="3">Home FC | 5 | +7 | 13</textarea></div>
              </div>
            </details>
          </div>

          <div class="dir-section">
            <h3>League table editor (manual)</h3>
            <div class="section-hint">Add, edit and remove rows here. The table on OBS is controlled only by these rows.</div>
            <div id="standings-editor"></div>
            <div class="row wrap" style="margin-top:8px;align-items:center">
              <button class="btn sm" id="standings-add">+ Add club</button>
              <button class="btn sm good" id="standings-apply-result">✅ Apply Result to Standings</button>
              <button class="btn sm primary" data-broadcast-trigger="standings">Show table on OBS</button>
              <span class="tiny muted" id="standings-apply-status"></span>
            </div>
          </div>

          <div class="dir-section">
            <h3>Tactical lineup output</h3>
            <div class="section-hint">Lineup display buttons live in Quick overlay controls. Auto-update keeps the OBS lineup in sync with roster edits.</div>
            <label class="check"><input type="checkbox" id="auto-update-lineup" checked> Auto-update Lineup</label>
          </div>

          <div class="dir-section">
            <h3>Goal stinger assets</h3>
            <div class="section-hint">Optional animation clips that play with a goal graphic.</div>
            <datalist id="asset-urls"></datalist>
            <div class="grid2">
              <div class="field"><label>Home stinger (.webm / .gif)</label><input id="goal-stinger-home" list="asset-urls" placeholder="/assets/goal-home.webm"></div>
              <div class="field"><label>Away stinger (.webm / .gif)</label><input id="goal-stinger-away" list="asset-urls" placeholder="/assets/goal-away.webm"></div>
            </div>
            <div class="row" style="margin-top:8px"><button class="btn sm" id="refresh-assets">Refresh asset URLs</button><span class="tiny muted">URLs come from the local Asset Manager.</span></div>
          </div>

          <div class="dir-section">
            <h3>VAR quick triggers</h3>
            <div class="section-hint">Show a VAR status on screen, then hide it when the decision is done.</div>
            <div class="row wrap">
              <button class="btn sm" id="var-check">VAR Check</button>
              <button class="btn sm good" id="var-goal">Goal Confirmed</button>
              <button class="btn sm bad" id="var-no-goal">Goal Disallowed</button>
              <button class="btn sm" id="var-no-penalty">No Penalty</button>
              <button class="btn sm" id="var-hide">Hide VAR</button>
            </div>
          </div>

          <div class="dir-section" style="margin-bottom:0">
            <h3>Reset / clear</h3>
            <div class="section-hint">Use these only when you need to clear graphics or start a fresh match.</div>
            <div class="row wrap"><button class="btn sm bad" id="btn-reset-new-match">Reset for New Match</button></div>
          </div>
        </section>
        <section class="tab-pane" data-pane="lineups">
          <div class="dir-toolbar-box" style="margin-bottom:12px">
            <div class="row" style="justify-content:space-between;align-items:center">
              <div>
                <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Team Preset Library</strong>
                <div class="tiny muted">Save a full squad (names, kit, crest, manager, formation) and load it into Home or Away in one click.</div>
              </div>
              <div class="row" style="gap:6px">
                <input id="team-preset-new-name" placeholder="New preset name" style="width:150px">
                <button class="btn sm primary" id="team-preset-save">💾 Save Team</button>
              </div>
            </div>
            <div class="row" style="gap:6px;margin-top:8px">
              <span class="tiny muted">Load into:</span>
              <select id="team-preset-select" style="width:190px"><option value="">Select a saved team…</option></select>
              <button class="btn sm" data-load-team-preset="home">Home XI</button>
              <button class="btn sm" data-load-team-preset="away">Away XI</button>
              <button class="btn sm bad" id="team-preset-delete" title="Delete the selected preset">🗑</button>
              <span class="tiny muted" id="team-preset-status">Presets are stored on this browser.</span>
            </div>
            <div id="team-preset-list" class="team-preset-list"></div>
          </div>
          <div class="grid2">
            <div class="field"><label>Home formation</label><select id="formation-home">${formationOptions()}</select></div>
            <div class="field"><label>Away formation</label><select id="formation-away">${formationOptions()}</select></div>
          </div>
          <div class="row" style="align-items:center;justify-content:space-between;margin-bottom:10px;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,.22);border:1px solid var(--line)">
            <div>
              <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Lineup Presentation Mode</strong>
              <div class="tiny muted">Switch between single-screen Wave Pitch or multi-slide PL Showcase.</div>
            </div>
            <div class="row" style="gap:6px">
              <button class="btn sm" id="lineup-style-pitch" data-lineup-style="pitch">🏟 Wave Pitch</button>
              <button class="btn sm" id="lineup-style-showcase" data-lineup-style="showcase">🎬 PL Showcase</button>
            </div>
          </div>
          <div class="grid2" style="margin-top:10px">
            <div class="field"><label>Pitch graphic style</label><select id="lineup-card-style"><option value="cards">EA FC cards</option><option value="jerseys">Jerseys</option></select></div>
            <div class="field" style="display:none" aria-hidden="true"><label>Lineup display mode</label><select id="lineup-display-mode"><option value="wave">Wave Pitch (single screen)</option><option value="showcase">PL Showcase (multi-slide)</option></select></div>
          </div>
          <div class="tiny muted" style="margin-top:6px">"Both XI / Comparison" always uses the side-by-side pitch view. Showcase mode applies to single-team Home/Away lineup displays.</div>
          <div class="sep"></div>
          <div class="lb-wrap">
            <div class="lb-head">
              <div class="row" style="gap:6px">
                <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Visual Grid Builder</strong>
                <button class="btn sm active" id="lb-side-home">Home XI</button>
                <button class="btn sm" id="lb-side-away">Away XI</button>
              </div>
              <div class="row" style="gap:8px;align-items:center">
                <label class="check tiny" style="gap:4px">
                  <input type="checkbox" id="lb-show-grid" checked> Grid
                </label>
                <label class="check tiny" style="gap:4px">
                  <input type="checkbox" id="lb-snap-grid" checked> Snap (2%)
                </label>
                <button class="btn sm" id="lb-reset-auto">Reset to Auto</button>
                <button class="btn sm" id="lb-reset-lineup" title="Reset the selected team's XI and bench to the default lineup">Reset lineup</button>
              </div>
            </div>
            <div class="lb-pitch show-grid" id="lb-pitch">
              <svg class="lb-pitch-lines" viewBox="0 0 1000 700" preserveAspectRatio="none">
                <rect x="0" y="0" width="1000" height="700" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <line x1="0" y1="350" x2="1000" y2="350" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <circle cx="500" cy="350" r="82" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <rect x="240" y="0" width="520" height="128" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <rect x="370" y="0" width="260" height="48" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <rect x="240" y="572" width="520" height="128" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
                <rect x="370" y="652" width="260" height="48" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4"/>
              </svg>
              <div class="lb-grid-overlay"></div>
              <div id="lb-nodes"></div>
            </div>
            <div class="tiny muted" style="margin-top:8px;text-align:center">Drag players to fine-tune positions. Changes apply to both Wave Pitch and PL Showcase. Grid is director-only.</div>
          </div>
          <div class="sep"></div>
          <div class="lineup-editor">${lineupEditor('home')}${lineupEditor('away')}</div>
          <div class="sep"></div>
          <div class="row wrap">
            <button class="btn" data-lineup-view="home">Show Home XI / Pitch Card</button>
            <button class="btn" data-lineup-view="away">Show Away XI / Pitch Card</button>
            <button class="btn" data-lineup-view="both">Show Both (Comparison)</button>
            <button class="btn bad" data-lineup-view="hide">Hide Lineup</button>
          </div>
        </section>
        <section class="tab-pane" data-pane="stats">
          <div class="grid2">${statFields()}</div>
          <label class="check" style="margin-top:10px"><input type="checkbox" id="auto-stats-goal" checked> Auto-update Shots &amp; Shots on Target on Goal</label>
          <div class="tiny muted" style="margin-top:4px">When enabled, logging a Goal automatically adds +1 Shot and +1 Shot on Target for that team (Undo Last reverses it).</div>
          <div class="sep"></div>
          <button class="btn" id="toggle-stats">Show HT / FT stats card</button>
          <div class="sep"></div>
          <div class="dir-toolbar-box" id="player-stats-panel" style="margin-bottom:14px">
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:8px">
              <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Player Stats &amp; Spotlight</strong>
              <div class="row" style="gap:6px;align-items:center">
                <button type="button" class="btn sm active" data-ps-side="home">Home</button>
                <button type="button" class="btn sm" data-ps-side="away">Away</button>
              </div>
            </div>
            <div class="tiny muted" style="margin:4px 0 8px">Select a squad player and edit match stats. Values save straight to the squad roster.</div>
            <div class="field" style="margin-bottom:6px">
              <label for="ps-player-select">Player</label>
              <select id="ps-player-select"></select>
            </div>
            <div class="tiny muted" id="ps-player-summary" style="margin-bottom:8px"></div>
            <div id="ps-stats-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:6px"></div>
            <div class="row wrap" style="margin-top:10px;gap:8px;align-items:center">
              <button type="button" class="btn sm primary" id="ps-trigger-card">Trigger Player Card</button>
              <button type="button" class="btn sm" id="ps-hide-card">Hide Card</button>
              <label class="check tiny" style="gap:4px;margin:0"><input type="checkbox" id="ps-auto-hide"> Auto-hide</label>
              <select id="ps-duration" style="width:78px" title="Auto-hide duration">
                <option value="8000">8s</option>
                <option value="10000">10s</option>
                <option value="15000">15s</option>
                <option value="20000">20s</option>
                <option value="30000">30s</option>
              </select>
            </div>
            <div class="sep" style="margin:12px 0 10px"></div>
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
              <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Compare Players</strong>
              <span class="tiny muted">1 Home vs 1 Away</span>
            </div>
            <div class="grid2" style="gap:8px">
              <div class="field" style="margin:0">
                <label for="pc-home-select">Home player</label>
                <select id="pc-home-select"></select>
              </div>
              <div class="field" style="margin:0">
                <label for="pc-away-select">Away player</label>
                <select id="pc-away-select"></select>
              </div>
            </div>
            <div class="row wrap" style="margin-top:10px;gap:8px;align-items:center">
              <button type="button" class="btn sm primary" id="pc-show-compare">Show Comparison</button>
              <button type="button" class="btn sm" id="pc-hide-compare">Hide Comparison</button>
              <label class="check tiny" style="gap:4px;margin:0"><input type="checkbox" id="pc-auto-hide"> Auto-hide</label>
              <select id="pc-duration" style="width:78px" title="Comparison auto-hide duration">
                <option value="8000">8s</option>
                <option value="10000">10s</option>
                <option value="15000">15s</option>
                <option value="20000">20s</option>
                <option value="30000">30s</option>
              </select>
            </div>
          </div>
          <div class="dir-toolbar-box" id="analytics-cards-panel" style="margin-bottom:14px">
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:8px">
              <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Analytics Cards (One-Click)</strong>
              <div class="row" style="gap:6px;align-items:center">
                <label class="check tiny" style="gap:4px;margin:0"><input type="checkbox" id="an-auto-hide"> Auto-hide</label>
                <select id="an-duration" style="width:78px" title="Analytics auto-hide duration">
                  <option value="8000">8s</option>
                  <option value="10000">10s</option>
                  <option value="15000">15s</option>
                  <option value="20000">20s</option>
                  <option value="30000">30s</option>
                </select>
              </div>
            </div>

            <div class="sep" style="margin:10px 0"></div>
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:6px">
              <strong style="font-size:11px;letter-spacing:.06em;text-transform:uppercase">Match Momentum Bar</strong>
              <div class="row" style="gap:6px;align-items:center">
                <label class="tiny muted" for="an-mom-count">Buckets</label>
                <select id="an-mom-count" style="width:62px">
                  <option value="6">6</option>
                  <option value="7">7</option>
                  <option value="8">8</option>
                  <option value="9">9</option>
                  <option value="10">10</option>
                </select>
                <button type="button" class="btn sm" id="an-mom-zero" title="Zero all buckets">Zero</button>
              </div>
            </div>
            <div class="tiny muted" style="margin:3px 0 6px">-100 = Away pressure · +100 = Home pressure across 0–90'.</div>
            <div id="an-mom-buckets" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px"></div>
            <div class="row wrap" style="margin-top:8px;gap:8px">
              <button type="button" class="btn sm primary" id="an-show-momentum">Show Momentum Bar</button>
              <button type="button" class="btn sm" id="an-hide-momentum">Hide</button>
            </div>

            <div class="sep" style="margin:12px 0 10px"></div>
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:6px">
              <strong style="font-size:11px;letter-spacing:.06em;text-transform:uppercase">xG &amp; Shot Map Summary</strong>
              <button type="button" class="btn sm" id="an-xg-auto" title="Sum player xG from both squads">Auto xG from squad</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:6px">
              <div style="border:1px solid rgba(128,128,128,.25);border-radius:8px;padding:7px 9px">
                <div class="tiny" style="font-weight:800;margin-bottom:4px">HOME</div>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <label class="tiny muted">xG <input type="number" min="0" step="0.01" data-xgs-side="home" data-xgs-field="xg" style="width:66px"></label>
                  <label class="tiny muted">Big Ch. <input type="number" min="0" step="1" data-xgs-side="home" data-xgs-field="bigChances" style="width:54px"></label>
                  <label class="tiny muted">In Box <input type="number" min="0" step="1" data-xgs-side="home" data-xgs-field="shotsInBox" style="width:54px"></label>
                </div>
                <div class="tiny muted" id="an-conv-home" style="margin-top:4px">Conversion: 0%</div>
              </div>
              <div style="border:1px solid rgba(128,128,128,.25);border-radius:8px;padding:7px 9px">
                <div class="tiny" style="font-weight:800;margin-bottom:4px">AWAY</div>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <label class="tiny muted">xG <input type="number" min="0" step="0.01" data-xgs-side="away" data-xgs-field="xg" style="width:66px"></label>
                  <label class="tiny muted">Big Ch. <input type="number" min="0" step="1" data-xgs-side="away" data-xgs-field="bigChances" style="width:54px"></label>
                  <label class="tiny muted">In Box <input type="number" min="0" step="1" data-xgs-side="away" data-xgs-field="shotsInBox" style="width:54px"></label>
                </div>
                <div class="tiny muted" id="an-conv-away" style="margin-top:4px">Conversion: 0%</div>
              </div>
            </div>
            <div class="row wrap" style="margin-top:8px;gap:8px">
              <button type="button" class="btn sm primary" id="an-show-xg">Show xG Summary</button>
              <button type="button" class="btn sm" id="an-hide-xg">Hide</button>
            </div>

            <div class="sep" style="margin:12px 0 10px"></div>
            <div class="row wrap" style="justify-content:space-between;align-items:center;gap:6px">
              <strong style="font-size:11px;letter-spacing:.06em;text-transform:uppercase">Top Performers / MOTM</strong>
              <div class="row" style="gap:4px">
                <button type="button" class="btn sm active" data-motm-mode="auto">Auto top 3</button>
                <button type="button" class="btn sm" data-motm-mode="manual">Manual</button>
              </div>
            </div>
            <div id="an-motm-manual" style="margin-top:6px;display:none">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px">
                <div class="field" style="margin:0"><label for="motm-pick-0">#1 MOTM</label><select id="motm-pick-0" data-motm-pick="0"></select></div>
                <div class="field" style="margin:0"><label for="motm-pick-1">#2 Runner-up</label><select id="motm-pick-1" data-motm-pick="1"></select></div>
                <div class="field" style="margin:0"><label for="motm-pick-2">#3 Third</label><select id="motm-pick-2" data-motm-pick="2"></select></div>
              </div>
            </div>
            <div class="tiny muted" id="an-motm-preview" style="margin-top:6px"></div>
            <div class="row wrap" style="margin-top:8px;gap:8px">
              <button type="button" class="btn sm primary" id="an-show-top">Show Top Performers</button>
              <button type="button" class="btn sm" id="an-hide-top">Hide</button>
            </div>
          </div>
          <div class="dir-toolbar-box">
            <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Full-Time Match Report</strong>
            <div class="tiny muted" style="margin:4px 0 10px">Generate a ready-to-share summary from the score, event log and stats snapshot.</div>
            <div class="row wrap" style="gap:6px">
              <button class="btn sm primary" id="report-open-btn">📄 Open Match Report</button>
              <button class="btn sm" id="report-copy-txt" title="Copy the TXT summary to the clipboard">📋 Copy TXT</button>
              <button class="btn sm" id="report-download-txt" title="Download the TXT summary">⬇ .txt</button>
              <button class="btn sm" id="report-download-json" title="Download the full match event log + stats snapshot">⬇ .json</button>
              <button class="btn sm" id="report-download-png" title="Download a 1200×675 summary graphic">🖼 .png</button>
            </div>
          </div>
        </section>
        <section class="tab-pane" data-pane="assets">
          <h3>Upload assets</h3>
          <div class="grid2">
            <div class="field"><label>Asset file — crest, sponsor bug, transparent .webm/.gif</label><input type="file" id="asset-file" accept="image/png,image/jpeg,image/svg+xml,image/gif,image/webp,video/mp4,video/webm"></div>
            <div class="field"><label>Assign uploaded file to</label><select id="asset-assign-target">
              <option value="none">Library only</option>
              <option value="homeLogo">Home Logo</option>
              <option value="awayLogo">Away Logo</option>
              <option value="goalHome">Home Goal Stinger</option>
              <option value="goalAway">Away Goal Stinger</option>
              <option value="sponsorBug">Floating Sponsor Bug</option>
              <option value="competitionLogo">Channel Logo (scorebug)</option>
            </select></div>
          </div>
          <div class="row" style="margin-top:8px;align-items:center"><button class="btn primary" id="asset-upload">Upload asset</button><button class="btn sm" id="refresh-assets-tab">Refresh library</button><input id="asset-url-input" type="url" placeholder="https://… image URL" style="flex:1;min-width:160px"><button class="btn sm" id="asset-save-url" title="Fetch an image URL into the local asset library (or keep the direct URL if blocked)">Save URL locally</button><span class="tiny muted" id="asset-upload-status">PNG / JPG / SVG / GIF / WebP / MP4 / WebM, up to 25 MB. Files are served from the local Asset Manager.</span></div>
          <div class="sep"></div>
          <h3>Asset library</h3>
          <div id="asset-library" class="asset-library"><div class="tiny muted">No assets uploaded yet. Upload a crest, sponsor bug or transparent animation above.</div></div>
          <div class="tiny muted" style="margin-top:6px">Use the small buttons on any asset to assign it instantly to a logo, stinger, sponsor bug or competition logo. The channel logo above also appears inside the Live and Highlight wipes.</div>
          <div class="sep"></div>
          <h3>Assignments</h3>
          <div class="grid3">
            <div class="field"><label>Home Logo</label><input id="asset-home-logo" list="asset-urls" placeholder="/assets/home-crest.png"></div>
            <div class="field"><label>Away Logo</label><input id="asset-away-logo" list="asset-urls" placeholder="/assets/away-crest.png"></div>
            <div class="field"><label>Channel Logo (scorebug)</label><input id="asset-competition-logo" list="asset-urls" placeholder="/assets/channel-logo.png"></div>
            <div class="field"><label>Home Goal Stinger</label><input id="asset-goal-home" list="asset-urls" placeholder="/assets/goal-home.webm"></div>
            <div class="field"><label>Away Goal Stinger</label><input id="asset-goal-away" list="asset-urls" placeholder="/assets/goal-away.webm"></div>
            <div class="field"><label>Sponsor Bug asset</label><input id="asset-sponsor-url" list="asset-urls" placeholder="/assets/sponsor.png"></div>
          </div>
          <div class="sep"></div>
          <h3>Broadcast ticker (3-row bottom bar)</h3>
          <div class="tiny muted" style="margin:-4px 0 10px">Manual only. Show for promotions, upcoming fixtures, or local tournament results. Hide anytime.</div>
          <div class="row" style="margin-bottom:10px"><button class="btn primary" id="ticker-show">Show ticker</button><button class="btn" id="ticker-hide">Hide ticker</button><span class="tiny muted" id="ticker-status"></span></div>
          <label class="check" style="margin-top:10px">
            <input type="checkbox" id="ticker-scroll-chk" checked>
            <span>Scroll Row 3 continuously</span>
          </label>
          <div class="field"><label>Row 1 (highlight)</label><input id="ticker-row1" placeholder="Follow us for more live matches"></div>
          <div class="field"><label>Row 2 (main message)</label><input id="ticker-row2" placeholder="Upcoming: Local Derby — Saturday 7:30 PM"></div>
          <div class="field"><label>Row 3 (details / results)</label><input id="ticker-row3" placeholder="Tournament Results: Tigers 2-1 Royals | Lions 0-0 United"></div>
          <div class="sep"></div>
          <h3>Floating sponsor bug</h3>
          <div class="grid3">
            <div class="field"><label>Corner position</label><select id="sponsor-bug-position">
              <option value="top-right">Top-Right</option>
              <option value="bottom-left">Bottom-Left</option>
              <option value="bottom-right">Bottom-Right</option>
            </select></div>
            <div class="field"><label>Scale — <span id="sponsor-bug-scale-val">100%</span></label><input type="range" id="sponsor-bug-scale" min="40" max="180" step="5" value="100"></div>
            <div class="field"><label>Visibility</label><div class="row"><button class="btn sm" id="sponsor-bug-toggle">Show sponsor bug</button><span class="tiny muted">Hidden in OBS until shown.</span></div></div>
          </div>
          <div class="sponsor-preview" id="sponsor-preview"><span class="empty">No sponsor bug assigned yet.</span></div>
          <div class="dir-toolbar-box" style="margin-top:10px" id="sponsor-logo-rotation-box">
            <div class="row wrap" style="gap:8px;align-items:center;justify-content:space-between">
              <div>
                <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Sponsor Logo Rotation</strong>
                <div class="tiny muted">Rotate sponsor logos on the scorebug or match ticker with a smooth crossfade.</div>
              </div>
              <label class="check tiny" style="gap:4px"><input type="checkbox" id="sponsors-enabled"> Enable</label>
            </div>
            <div class="grid3" style="margin-top:10px;align-items:end">
              <div class="field" style="margin:0"><label>Slot position</label><select id="sponsors-position"><option value="scorebug">Scorebug Corner</option><option value="ticker">Match Ticker</option></select></div>
              <div class="field" style="margin:0"><label>Rotation interval (10–120s)</label><input type="number" id="sponsors-interval" min="10" max="120" step="5" value="30"></div>
              <div class="field" style="margin:0"><label>Short name (optional)</label><input id="sponsors-name" placeholder="Sponsor name"></div>
            </div>
            <div class="row wrap" style="margin-top:10px;gap:8px;align-items:center">
              <input type="file" id="sponsors-file" accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif" style="max-width:260px">
              <button class="btn sm" id="sponsors-add-file" type="button">Add upload</button>
              <input id="sponsors-url" type="url" placeholder="https://… image URL" style="flex:1;min-width:180px">
              <button class="btn sm" id="sponsors-add-url" type="button">Add URL</button>
            </div>
            <div class="tiny muted" id="sponsors-status" style="margin-top:8px"></div>
            <div id="sponsors-list" class="asset-library" style="margin-top:8px"><div class="tiny muted">No sponsor logos yet. Add a local upload or image URL.</div></div>
          </div>
          <div class="sep"></div>
          <h3>Audio / SFX Stingers (OBS only)</h3>
          <div class="tiny muted" style="margin:-4px 0 10px">Plays only inside the OBS Browser Source. Custom MP3/WAV URLs are optional — built-in Web Audio stingers work with no files.</div>
          <div class="grid3">
            <label class="check"><input type="checkbox" id="sfx-enabled"> Enable SFX stingers</label>
            <div class="field"><label>Volume — <span id="sfx-volume-val">65%</span></label><input type="range" id="sfx-volume" min="0" max="100" step="5" value="65"></div>
            <div class="field"><label>Test</label><div class="row wrap"><button class="btn sm" id="sfx-test-goal">Goal</button><button class="btn sm" id="sfx-test-card">Card</button><button class="btn sm" id="sfx-test-whistle">Whistle</button><button class="btn sm" id="sfx-test-wipe">Wipe</button></div></div>
          </div>
          <div class="grid2" style="margin-top:10px">
            <div class="field"><label>Goal sound URL (optional)</label><input id="sfx-goal-url" list="asset-urls" placeholder="/assets/goal.mp3"></div>
            <div class="field"><label>Card sound URL (optional)</label><input id="sfx-card-url" list="asset-urls" placeholder="/assets/card.mp3"></div>
            <div class="field"><label>Whistle / offside URL (optional)</label><input id="sfx-whistle-url" list="asset-urls" placeholder="/assets/whistle.mp3"></div>
            <div class="field"><label>Wipe / replay URL (optional)</label><input id="sfx-wipe-url" list="asset-urls" placeholder="/assets/wipe.mp3"></div>
          </div>
          <div class="sep"></div>
          <h3>Custom Lower-Third &amp; Scoreboard Intro builder</h3>
          <div class="grid3">
            <div class="field"><label>Preset name</label><input id="preset-name" placeholder="e.g. Match Title Card"></div>
            <div class="field"><label>Template</label><select id="preset-variant">
              <option value="lower-third">Custom Lower-Third</option>
              <option value="title-card">Match Title Card / Scoreboard Intro</option>
              <option value="full-time">Full-Time Summary</option>
            </select></div>
            <div class="field"><label>Tag / kicker</label><input id="preset-tag" placeholder="MATCHDAY"></div>
          </div>
          <div class="grid2" style="margin-top:10px">
            <div class="field"><label>Title</label><input id="preset-title" placeholder="Man City vs Real Madrid"></div>
            <div class="field"><label>Subtitle / details</label><input id="preset-sub" placeholder="UEFA Champions League"></div>
          </div>
          <div class="grid3" style="margin-top:10px">
            <div class="field"><label>Logo URL (competition / team)</label><input id="preset-logo" list="asset-urls" placeholder="/assets/competition.png"></div>
            <div class="field"><label>Stadium</label><input id="preset-venue" placeholder="Etihad Stadium"></div>
            <div class="field"><label>Kick-off time</label><input id="preset-kickoff" placeholder="20:00"></div>
          </div>
          <div class="grid2" style="margin-top:10px">
            <div class="field"><label>Duration (seconds)</label><input id="preset-duration" type="number" min="1" max="60" value="7"></div>
            <label class="check"><input type="checkbox" id="preset-hold"> Hold on screen until cleared</label>
          </div>
          <div class="row" style="margin-top:10px"><button class="btn primary" id="preset-save">Save preset</button><button class="btn sm" id="preset-clear-form">Clear form</button><span class="tiny muted" id="preset-status">Presets sync to every device and survive server restarts.</span></div>
          <div class="sep"></div>
          <h3>Saved presets — one-click trigger</h3>
          <div class="tiny muted" style="margin:-4px 0 8px">Click <strong>Trigger</strong> to send a preset live to OBS. Use <strong>Clear graphics</strong> in the right sidebar to remove it.</div>
          <div id="preset-list" class="preset-list"></div>
        </section>
        <section class="tab-pane" data-pane="skins">
          <div class="tiny muted" style="margin-bottom:10px">Themes visibly change OBS scorebug style (shape/colors/font/accents). Pick one, then optionally fine-tune custom colors.</div>
          <div class="grid4">
            <button class="btn skin-btn" data-skin="pl" style="display:flex;align-items:center;gap:10px;text-align:left"><span aria-hidden="true" style="flex:0 0 18px;width:18px;height:18px;border-radius:4px;background:linear-gradient(135deg,#37003c,#5b0b63);border:1px solid rgba(0,255,133,.7);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)"></span><span>Premier League</span></button>
            <button class="btn skin-btn" data-skin="laliga" style="display:flex;align-items:center;gap:10px;text-align:left"><span aria-hidden="true" style="flex:0 0 18px;width:18px;height:18px;border-radius:2px;background:linear-gradient(135deg,#121212,#2a2a2a);border:1px solid rgba(255,75,68,.8);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)"></span><span>LaLiga</span></button>
            <button class="btn skin-btn" data-skin="ucl" style="display:flex;align-items:center;gap:10px;text-align:left"><span aria-hidden="true" style="flex:0 0 18px;width:18px;height:18px;border-radius:2px;background:linear-gradient(135deg,#040b1d 0%,#091633 55%,#0b2f7a 100%);border:1px solid rgba(34,211,238,.9);box-shadow:0 0 0 1px rgba(59,130,246,.28),inset 0 1px 0 rgba(255,255,255,.22)"></span><span>UCL / Night Cup</span></button>
            <button class="btn skin-btn" data-skin="custom" style="display:flex;align-items:center;gap:10px;text-align:left"><span aria-hidden="true" style="flex:0 0 18px;width:18px;height:18px;border-radius:4px;background:linear-gradient(135deg,#111827,#334155);border:1px solid rgba(76,201,255,.75);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)"></span><span>Custom League</span></button>
          </div>
          <div class="sep"></div>
          <h3>Custom league colors</h3>
          <div class="grid4">
            <div class="field"><label>Background</label><input type="color" id="skin-bg" value="#111827"></div>
            <div class="field"><label>Foreground</label><input type="color" id="skin-fg" value="#ffffff"></div>
            <div class="field"><label>Accent</label><input type="color" id="skin-accent" value="#4cc9ff"></div>
            <div class="field"><label>Accent 2</label><input type="color" id="skin-accent2" value="#ffcf5a"></div>
          </div>
          <div class="sep"></div>
          <h3>Custom geometry & motion</h3>
          <div class="grid2">
            <div class="field"><label>Corner style</label>
              <select id="skin-corner">
                <option value="sharp">Sharp</option>
                <option value="modern" selected>Modern</option>
                <option value="pill">Pill</option>
              </select>
            </div>
            <div class="field"><label>Motion feel</label>
              <select id="skin-motion">
                <option value="snappy">Snappy</option>
                <option value="balanced" selected>Balanced</option>
                <option value="cinematic">Cinematic</option>
              </select>
            </div>
          </div>
          <div class="tiny muted" style="margin-top:8px">Corner style and motion apply live to the Custom skin (and can be previewed by switching to Custom).</div>
          <div class="sep"></div>
          <div class="dir-toolbar-box" style="margin-top:10px">
            <div class="row wrap" style="gap:8px;align-items:center;justify-content:space-between">
              <div>
                <strong style="font-size:12px;letter-spacing:.08em;text-transform:uppercase">Brand Kit</strong>
                <div class="tiny muted">Export/Import full brand settings (colors, sponsors, presets).</div>
              </div>
              <div class="row" style="gap:6px">
                <button type="button" class="btn sm" id="brand-kit-export" title="Download current settings as a .json file">Export Kit</button>
                <button type="button" class="btn sm primary" id="brand-kit-import-btn">Import Kit</button>
                <input type="file" id="brand-kit-file" accept=".json" style="display:none">
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
    <aside class="side-col">
      <div class="card side-card">
        <h2>Quick overlay controls</h2>
        <div class="tiny muted" style="margin:-4px 0 10px">Fast access to the most common on-screen controls.</div>
        <div class="grid2 side-quick-controls">
          <button class="btn" id="toggle-scorebug">Scorebug on/off</button>
          <button class="btn" id="toggle-stats-side">Stats card</button>
          <button class="btn" data-lineup-view="home">Home XI / Pitch Card</button>
          <button class="btn" data-lineup-view="away">Away XI / Pitch Card</button>
          <button class="btn" data-lineup-view="both">Both XI</button>
          <button class="btn bad clear-all-btn" id="clear-side">Clear graphics</button>
        </div>
        <div class="row wrap" style="gap:8px;margin-top:10px;align-items:center">
          <button class="btn sm" id="toggle-match-ticker">Match Ticker: Off</button>
          <input id="ticker-custom-text" placeholder="Ticker note (optional)" style="flex:1;min-width:160px">
        </div>
        <div class="tiny muted" style="margin-top:10px">Use Home/Away XI to show that team's pitch card/lineup on OBS. Match ticker auto-rotates key events + live stats.</div>
        <div class="hotkey-legend"><strong>Hotkeys</strong> <button type="button" class="btn sm" id="hotkeys-manage-btn" style="padding:2px 6px;font-size:10px">⌨ Customize</button> <button type="button" class="btn sm" id="hotkeys-cheatsheet-btn" style="padding:2px 6px;font-size:10px">? Hotkeys</button><br><span id="hotkey-legend-text">Space: Clock · G: Goal · Y/R: Card · O: Offside · W: Wipe · C: Clear · 1/2/3: Home/Away/Both XI</span><br><span class="tiny muted">Shift+Key = Away (G/Y/R/O)</span></div>
      </div>
      <div class="card side-card obs-ws-card" id="obs-bridge-card">
        <div class="obs-ws-head">
          <h2>OBS Auto-Bridge</h2>
          <span class="obs-ws-state"><span class="obs-ws-dot" id="obs-ws-dot"></span><span id="obs-ws-state-label">Disabled</span></span>
        </div>
        <div class="obs-ws-checks" style="margin-top:0">
          <label><input type="checkbox" id="obs-ws-enabled"> Enable OBS WebSocket bridge</label>
        </div>
        <div class="field"><label for="obs-ws-url">WebSocket URL (ws://host:port)</label><input type="text" id="obs-ws-url" class="mono" placeholder="ws://127.0.0.1:4455" autocomplete="off" spellcheck="false"></div>
        <div class="field"><label for="obs-ws-password">WebSocket Password</label><input type="password" id="obs-ws-password" placeholder="OBS password (if set)" autocomplete="off"></div>
        <div class="grid2">
          <div class="field"><label for="obs-ws-replay-scene">Replay Cam scene</label><input type="text" id="obs-ws-replay-scene" placeholder="Replay Cam" autocomplete="off"></div>
          <div class="field"><label for="obs-ws-live-scene">Live Cam scene</label><input type="text" id="obs-ws-live-scene" placeholder="Live Cam" autocomplete="off"></div>
        </div>
        <div class="obs-ws-checks">
          <label><input type="checkbox" id="obs-ws-save-on-goal"> Save Replay Buffer on Goal</label>
          <label style="justify-content:space-between">Replay hold (sec)<input type="number" id="obs-ws-replay-secs" min="1" max="60" step="1" value="6" style="width:70px"></label>
        </div>
        <div class="row wrap" style="gap:6px">
          <button type="button" class="btn sm" id="obs-ws-test">Test Connection</button>
          <button type="button" class="btn sm" id="obs-ws-save-now">Save Buffer</button>
          <button type="button" class="btn sm primary" id="obs-ws-replay-switch" style="flex:1;min-width:120px">Replay Switch</button>
        </div>
        <div class="obs-ws-flow">Replay Buffer → Wait → Live Cam</div>
        <div class="obs-ws-note" id="obs-ws-note">Optional · Off by default. Enable OBS WebSocket in OBS → Tools → WebSocket Server Settings (default port 4455).</div>
      </div>
      <div class="card side-card">
        <h2>Network info</h2>
        <div class="tiny muted" style="margin:-4px 0 8px">Share these links with devices on the same network.</div>
        <div id="network-info" class="tiny muted">
          <div><b>LAN IP:</b> <span class="mono">Detecting LAN address…</span></div>
          <div class="net-url-row"><div><b>Phone:</b><br><span class="mono">…</span></div><button type="button" class="net-copy-btn" data-copy-network="phone" title="Copy Phone URL">📋 Copy</button></div>
          <div class="net-url-row"><div><b>OBS:</b><br><span class="mono">…</span></div><button type="button" class="net-copy-btn" data-copy-network="obs" title="Copy OBS URL">📋 Copy</button></div>
        </div>
        <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">
          <label class="tiny" style="display:flex;align-items:center;gap:5px"><input type="checkbox" id="pair-pin-enabled"> Require PIN</label>
          <input id="pair-pin-input" type="text" inputmode="numeric" maxlength="6" placeholder="4–6 digits" class="mono" style="width:96px" disabled>
          <button class="btn" id="pair-pin-generate" type="button" disabled>Generate</button>
          <button class="btn primary" id="pair-pin-save" type="button">Save PIN</button>
        </div>
        <div id="pair-pin-status" class="tiny muted" style="margin-top:5px">Optional pairing PIN for LAN phones; localhost stays open.</div>
      </div>
      <div class="card side-card">
        <h2>URL modes</h2>
        <div class="tiny muted" style="margin:-4px 0 8px">Which page to open for each job.</div>
        <div class="tiny muted">
          <div><code>/</code> — director deck</div>
          <div><code>/studio</code> — Visual CMS Studio</div>
        </div>
      </div>
    </aside>
  </div>`;
}
function teamFields(side){
  const label=side==='home'?'Home':'Away';
  return `<div>
    <h3>${label} team</h3>
    <div class="grid2">
      <div class="field"><label>Name</label><input data-team="${side}" data-key="teamNames" value=""></div>
      <div class="field"><label>Abbreviation</label><input data-team="${side}" data-key="abbreviations" maxlength="3"></div>
      <div class="field"><label>Primary kit</label><input data-team="${side}" data-key="primary" type="color"></div>
      <div class="field"><label>Secondary kit</label><input data-team="${side}" data-key="secondary" type="color"></div>
      <div class="field"><label>Kit pattern</label><select id="kit-pattern-${side}"><option value="solid">Solid</option><option value="stripes">Stripes</option><option value="hoops">Hoops</option><option value="halves">Halves</option></select></div>
      <div class="field"><label>Manager</label><input id="manager-${side}" placeholder="Head coach"></div>
    </div>
    <div class="field" style="margin-top:10px"><label>Team Logo / Badge URL (optional)</label><div class="row" style="gap:6px;align-items:center"><input data-team="${side}" data-key="logo" placeholder="https://… or data:image/png;base64,…" style="flex:1;min-width:0"><button type="button" class="btn sm" data-upload-logo="${side}" title="Upload team crest" style="width:28px;height:30px;padding:0;flex:none">📁</button></div></div>
  </div>`;
}
const FORMATION_OPTIONS = ['4-3-3','4-2-3-1','4-4-2','3-5-2','3-4-2-1','4-1-4-1','5-3-2','Custom'];
const ROLE_OPTIONS = ['GK','LB','LWB','LCB','CB','RCB','RB','RWB','LDM','DM','CDM','RDM','LCM','CM','RCM','LM','RM','LAM','AM','CAM','RAM','LW','LF','CF','ST','RF','RW'];
function formationOptions(){
  return FORMATION_OPTIONS.map(f=>`<option value="${esc(f)}">${f === 'Custom' ? 'Custom (By Player Positions)' : f}</option>`).join('');
}
function positionOptions(selected=''){
  const sel = normalizePos(selected);
  return ROLE_OPTIONS.map(r=>`<option value="${r}"${r===sel?' selected':''}>${r}</option>`).join('');
}
function lineupEditor(side){
  return `<div class="side-editor">
    <h3>${side==='home'?'Home':'Away'} Squad</h3>
    <div class="tiny muted" style="margin:-4px 0 8px">Starting XI (mark captain with ★)</div>
    <div data-lineup="${side}"></div>
    <button class="btn sm" data-add-player="${side}">+ Add XI player</button>
    <div class="sep" style="margin:10px 0"></div>
    <div class="tiny muted" style="margin-bottom:8px">Bench / Substitutes</div>
    <div data-bench="${side}"></div>
    <button class="btn sm" data-add-bench="${side}">+ Add bench player</button>
  </div>`;
}
function statFields(){
  const labels=[['possession','Possession %'],['shots','Shots'],['shotsOnTarget','On target'],['corners','Corners'],['fouls','Fouls'],['offsides','Offsides'],['yellowCards','Yellow cards'],['redCards','Red cards'],['saves','Saves']];
  return labels.map(([key,label])=>`<div class="field"><label>${label} — H / A</label><div class="grid2"><input type="number" data-stat="${key}" data-side="home"><input type="number" data-stat="${key}" data-side="away"></div></div>`).join('');
}

/* ---- Player match stats editor + spotlight card lifecycle ---- */
const PLAYER_STAT_FIELDS = [
  ['goals','Goals',1],
  ['assists','Assists',1],
  ['shots','Shots',1],
  ['shotsOnTarget','Shots on Target',1],
  ['passes','Passes',1],
  ['passesCompleted','Passes Comp.',1],
  ['tackles','Tackles',1],
  ['interceptions','Interceptions',1],
  ['fouls','Fouls',1],
  ['yellow','Yellow',1],
  ['red','Red',1],
  ['xg','xG',0.1],
  ['minutesPlayed','Minutes Played',1],
  ['rating','Rating /10',0.1,10],
];
const SPOTLIGHT_OVERLAY_KEYS = ['playerCard', 'playerCompare', 'momentum', 'xgSummary', 'topPerformers'];
const spotlightTimers = new Map();
let psSide = 'home';
const psSelectedKey = { home: 'xi:0', away: 'xi:0' };
const cmpSelectedKey = { home: 'xi:8', away: 'xi:8' };

function spotlightNullMap(){
  const out = {};
  for(const k of SPOTLIGHT_OVERLAY_KEYS) out[k] = null;
  return out;
}
function clearSpotlightTimer(key){
  const entry = spotlightTimers.get(key);
  if(!entry) return;
  clearTimeout(entry.exitTimer);
  clearTimeout(entry.clearTimer);
  spotlightTimers.delete(key);
}
function clearSpotlightTimersFor(keys){
  if(Array.isArray(keys)) keys.forEach(clearSpotlightTimer);
  else [...spotlightTimers.keys()].forEach(clearSpotlightTimer);
}
function psAutoHidePref(){
  try { return localStorage.getItem('pitchcast-ps-autohide') !== '0'; } catch { return true; }
}
function psDurationPref(){
  try {
    const v = Number(localStorage.getItem('pitchcast-ps-duration'));
    return [8000,10000,15000,20000,30000].includes(v) ? v : 10000;
  } catch { return 10000; }
}
const EVENT_AUTOHIDE_KEY = 'pitchcast-autohide-durations-v1';
const EVENT_AUTOHIDE_DEFAULTS = { goal: 7000, card: 5000, sub: 6000, lowerThird: 8000, wipe: 2000 };
function loadAutoHideDurations(){
  try {
    const raw = localStorage.getItem(EVENT_AUTOHIDE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const out = { ...EVENT_AUTOHIDE_DEFAULTS };
    for(const [key, val] of Object.entries(parsed)){
      if(typeof val === 'number' && val >= 1 && val <= 60) out[key] = val * 1000;
    }
    return out;
  } catch { return EVENT_AUTOHIDE_DEFAULTS; }
}
function saveAutoHideDurations(d){
  try { localStorage.setItem(EVENT_AUTOHIDE_KEY, JSON.stringify(d)); } catch {}
}
function autoHideDurationMs(key){
  const durations = loadAutoHideDurations();
  const v = durations[key];
  return typeof v === 'number' && v > 0 ? v : (EVENT_AUTOHIDE_DEFAULTS[key] || 5000);
}
const cardProgressTimers = new Map();
function clearCardProgressTimer(key){
  const t = cardProgressTimers.get(key);
  if(!t) return;
  clearInterval(t.interval);
  clearTimeout(t.timeout);
  cardProgressTimers.delete(key);
}
function setCardBadge(key, remainingMs){
  const sec = Math.max(0, Math.ceil(remainingMs / 1000));
  $$(`[data-ah="${key}"] .event-on-air-badge`).forEach(badge=>{
    badge.textContent = `● ON AIR • ${sec}s`;
  });
}
function activateCardProgress(key, eventName){
  let buttons = $$(`[data-ah="${key}"]`);
  if(!buttons.length) return;
  // If multiple cards share the same key (e.g. yellow/red), only activate the matching one.
  if(eventName){
    const specific = buttons.filter(b => String(b.dataset.event || '').includes(eventName));
    if(specific.length) buttons = specific;
  }
  // Remove active from any other event card (only one overlay is shown at a time).
  $$(`[data-ah]`).forEach(b=>{
    const k = b.dataset.ah;
    if(k && k !== key) deactivateCardProgress(k);
  });
  // Also clear same-key siblings that are not the active target.
  $$(`[data-ah="${key}"]`).forEach(b=>{ if(!buttons.includes(b)){ b.classList.remove('event-active'); b.style.removeProperty('--progress-duration'); const badge=b.querySelector('.event-on-air-badge'); if(badge) badge.textContent='● ON AIR'; } });
  clearCardProgressTimer(key);
  const durationMs = autoHideDurationMs(key);
  const startedAt = Date.now();
  buttons.forEach(b=>{
    b.classList.remove('event-active');
    b.style.removeProperty('--progress-duration');
    // Restart the CSS animation on re-trigger.
    void b.offsetWidth;
    b.classList.add('event-active');
    b.style.setProperty('--progress-duration', `${durationMs / 1000}s`);
  });
  setCardBadge(key, durationMs);
  const interval = setInterval(()=>{
    const remaining = durationMs - (Date.now() - startedAt);
    if(remaining <= 0){
      clearCardProgressTimer(key);
      deactivateCardProgress(key);
      return;
    }
    // Update only active buttons for this key.
    buttons.forEach(b=>{
      const badge = b.querySelector('.event-on-air-badge');
      if(badge) badge.textContent = `● ON AIR • ${Math.max(0, Math.ceil(remaining / 1000))}s`;
    });
  }, 250);
  const timeout = setTimeout(()=>{
    clearCardProgressTimer(key);
    deactivateCardProgress(key);
  }, durationMs);
  cardProgressTimers.set(key, { interval, timeout, startedAt, durationMs });
}
function deactivateCardProgress(key){
  clearCardProgressTimer(key);
  const buttons = $$(`[data-ah="${key}"]`);
  if(!buttons.length) return;
  buttons.forEach(b=>{
    b.classList.remove('event-active');
    b.style.removeProperty('--progress-duration');
    const badge = b.querySelector('.event-on-air-badge');
    if(badge) badge.textContent = '● ON AIR';
  });
}
function psEntry(side = psSide, key = psSelectedKey[side]){
  const s = side === 'away' ? 'away' : 'home';
  const xi = roster(s), bench = benchRoster(s);
  const parts = String(key || '').split(':');
  let pool = parts[0] === 'bench' ? 'bench' : 'xi';
  let index = Number(parts[1]);
  let list = pool === 'bench' ? bench : xi;
  if(!Number.isInteger(index) || index < 0 || index >= list.length){
    if(xi.length){ pool = 'xi'; index = 0; list = xi; }
    else if(bench.length){ pool = 'bench'; index = 0; list = bench; }
    else return null;
    psSelectedKey[s] = `${pool}:0`;
  }
  return { side: s, pool, index, player: list[index] };
}
function psPlayerOptionsHtml(side){
  const s = side === 'away' ? 'away' : 'home';
  const opt = (p, pool, i) => {
    const k = `${pool}:${i}`;
    const num = jerseyNum(p, '');
    const label = `${num ? '#' + num + ' ' : ''}${p.name || 'Player ' + (i + 1)}${p.pos ? ' (' + p.pos + ')' : ''}${pool === 'bench' ? ' · Bench' : ''}`;
    return `<option value="${esc(k)}">${esc(label)}</option>`;
  };
  const xi = roster(s), bench = benchRoster(s);
  let html = '';
  if(xi.length) html += `<optgroup label="Starting XI">${xi.map((p,i)=>opt(p,'xi',i)).join('')}</optgroup>`;
  if(bench.length) html += `<optgroup label="Bench">${bench.map((p,i)=>opt(p,'bench',i)).join('')}</optgroup>`;
  return html || '<option value="">No players in squad</option>';
}
function updatePlayerStatValue(side, pool, index, statKey, rawValue){
  const def = PLAYER_STAT_FIELDS.find(d => d[0] === statKey);
  if(!def) return false;
  const xi = roster(side).map(p => ({ ...p }));
  const bench = benchRoster(side).map(p => ({ ...p }));
  const list = pool === 'bench' ? bench : xi;
  const target = list[index];
  if(!target) return false;
  const num = Number(rawValue);
  let val = Number.isFinite(num) ? Math.max(0, num) : 0;
  if(def[3] != null) val = Math.min(def[3], val);
  if(def[2] === 1) val = Math.round(val);
  const stats = PC.normalizePlayerStats({ ...(target.stats || {}), [statKey]: val });
  list[index] = { ...target, stats };
  commitRoster(side, xi, bench);
  return true;
}
function showSpotlightTrigger(key, payload, opts = {}){
  clearSpotlightTimer(key);
  const autoHide = opts.autoHide !== false;
  const duration = Math.max(3000, Math.min(60000, Number(opts.duration) || 10000));
  const startedAt = Date.now();
  const trigger = { ...payload, active: true, startedAt, hold: !autoHide, duration, exiting: false };
  const triggers = { [key]: trigger, stats: false };
  const others = Array.isArray(opts.exclusive) ? opts.exclusive.filter(k => k !== key) : [];
  for(const other of others){ clearSpotlightTimer(other); triggers[other] = null; }
  sync.update({ activeOverlayTriggers: triggers, activeOverlays: { stats: false } });
  if(!autoHide) return trigger;
  const exitTimer = setTimeout(() => {
    const cur = state.activeOverlayTriggers?.[key];
    if(!cur || cur.startedAt !== startedAt || cur.exiting) return;
    sync.update({ activeOverlayTriggers: { [key]: { ...cur, exiting: true } } });
  }, Math.max(500, duration - 550));
  const clearTimer = setTimeout(() => {
    spotlightTimers.delete(key);
    const cur = state.activeOverlayTriggers?.[key];
    if(!cur || cur.startedAt !== startedAt) return;
    sync.update({ activeOverlayTriggers: { [key]: null } });
  }, duration);
  spotlightTimers.set(key, { exitTimer, clearTimer });
  return trigger;
}
function hideSpotlightTrigger(key, immediate = false){
  clearSpotlightTimer(key);
  const cur = state.activeOverlayTriggers?.[key];
  if(!cur) return;
  if(immediate){
    sync.update({ activeOverlayTriggers: { [key]: null } });
    return;
  }
  if(!cur.exiting) sync.update({ activeOverlayTriggers: { [key]: { ...cur, exiting: true } } });
  const startedAt = cur.startedAt;
  const clearTimer = setTimeout(() => {
    spotlightTimers.delete(key);
    const now = state.activeOverlayTriggers?.[key];
    if(!now || now.startedAt !== startedAt) return;
    sync.update({ activeOverlayTriggers: { [key]: null } });
  }, 480);
  spotlightTimers.set(key, { exitTimer: null, clearTimer });
}
function triggerPlayerCard(){
  const entry = psEntry();
  if(!entry){ toast('No player available — add squad players in Lineups first.'); return; }
  const { side, player: p } = entry;
  const team = getTeam(side);
  const stats = PC.normalizePlayerStats(p.stats);
  const autoHideEl = $('#ps-auto-hide');
  const autoHide = autoHideEl ? autoHideEl.checked : psAutoHidePref();
  const duration = Number($('#ps-duration')?.value) || psDurationPref();
  showSpotlightTrigger('playerCard', {
    side,
    minute: minuteNow(),
    player: { num: jerseyNum(p, ''), name: String(p.name || 'Player'), pos: String(p.pos || ''), photo: String(p.photo || '') },
    stats,
    passPct: PC.playerPassPct(stats),
    team: { name: team.name, code: team.code, primary: team.primary, secondary: team.secondary, logoUrl: team.logoUrl },
  }, { autoHide, duration, exclusive: SPOTLIGHT_OVERLAY_KEYS });
  toast(`Player Card live on OBS: ${p.name || 'Player'}`);
}
function pcAutoHidePref(){
  try { return localStorage.getItem('pitchcast-pc-autohide') !== '0'; } catch { return true; }
}
function pcDurationPref(){
  try {
    const v = Number(localStorage.getItem('pitchcast-pc-duration'));
    return [8000,10000,15000,20000,30000].includes(v) ? v : 10000;
  } catch { return 10000; }
}
function cmpEntry(side){
  const s = side === 'away' ? 'away' : 'home';
  const xi = roster(s), bench = benchRoster(s);
  const parts = String(cmpSelectedKey[s] || '').split(':');
  let pool = parts[0] === 'bench' ? 'bench' : 'xi';
  let index = Number(parts[1]);
  let list = pool === 'bench' ? bench : xi;
  if(!Number.isInteger(index) || index < 0 || index >= list.length){
    const preferred = xi.length > 8 ? 8 : 0;
    if(xi.length){ pool = 'xi'; index = preferred; list = xi; }
    else if(bench.length){ pool = 'bench'; index = 0; list = bench; }
    else return null;
    cmpSelectedKey[s] = `${pool}:${index}`;
  }
  return { side: s, pool, index, player: list[index] };
}
function cmpSidePayload(entry){
  const { side, player: p } = entry;
  const team = getTeam(side);
  const stats = PC.normalizePlayerStats(p.stats);
  return {
    player: { num: jerseyNum(p, ''), name: String(p.name || 'Player'), pos: String(p.pos || ''), photo: String(p.photo || '') },
    stats,
    passPct: PC.playerPassPct(stats),
    team: { name: team.name, code: team.code, primary: team.primary, secondary: team.secondary, logoUrl: team.logoUrl },
  };
}
function triggerPlayerCompare(){
  const home = cmpEntry('home'), away = cmpEntry('away');
  if(!home || !away){ toast('Select one Home and one Away squad player (add players in Lineups first).'); return; }
  const autoHide = $('#pc-auto-hide') ? $('#pc-auto-hide').checked : pcAutoHidePref();
  const duration = Number($('#pc-duration')?.value) || pcDurationPref();
  showSpotlightTrigger('playerCompare', {
    minute: minuteNow(),
    home: cmpSidePayload(home),
    away: cmpSidePayload(away),
  }, { autoHide, duration, exclusive: SPOTLIGHT_OVERLAY_KEYS });
  toast(`Comparison live: ${home.player.name || 'Home'} vs ${away.player.name || 'Away'}`);
}
function renderComparePanelControls(){
  const autoEl = $('#pc-auto-hide');
  if(autoEl && document.activeElement !== autoEl) autoEl.checked = pcAutoHidePref();
  const durEl = $('#pc-duration');
  if(durEl){
    if(document.activeElement !== durEl) durEl.value = String(pcDurationPref());
    durEl.disabled = !(autoEl ? autoEl.checked : pcAutoHidePref());
  }
  for(const side of ['home', 'away']){
    const select = $(side === 'home' ? '#pc-home-select' : '#pc-away-select');
    if(!select) continue;
    const xi = roster(side), bench = benchRoster(side);
    const sig = side + '|' + xi.map(p => `${jerseyNum(p)}:${p.name}:${p.pos}`).join(',') + '|' + bench.map(p => `${jerseyNum(p)}:${p.name}:${p.pos}`).join(',');
    if(select.dataset.sig !== sig && document.activeElement !== select && !selectDropdownOpen){
      select.innerHTML = psPlayerOptionsHtml(side);
      select.dataset.sig = sig;
    }
    const entry = cmpEntry(side);
    const want = entry ? `${entry.pool}:${entry.index}` : '';
    if(document.activeElement !== select && select.value !== want) select.value = want;
  }
}
function anAutoHidePref(){
  try { return localStorage.getItem('pitchcast-an-autohide') !== '0'; } catch { return true; }
}
function anDurationPref(){
  try {
    const v = Number(localStorage.getItem('pitchcast-an-duration'));
    return [8000,10000,15000,20000,30000].includes(v) ? v : 15000;
  } catch { return 15000; }
}
function anCandidates(){
  const out = [];
  for(const side of ['home', 'away']){
    const xi = roster(side), bench = benchRoster(side);
    xi.forEach((p, i) => out.push({ side, pool: 'xi', index: i, key: `${side}:xi:${i}`, player: p }));
    bench.forEach((p, i) => out.push({ side, pool: 'bench', index: i, key: `${side}:bench:${i}`, player: p }));
  }
  return out;
}
function anTopPerformers(an){
  return PC.rankTopPerformers(anCandidates(), an.motm);
}
function commitMomentumBucket(index, rawValue){
  const an = PC.normalizeAnalytics(state.analytics);
  const buckets = an.momentum.buckets.slice();
  if(!Number.isInteger(index) || index < 0 || index >= buckets.length) return;
  const n = Number(rawValue);
  buckets[index] = Math.round(clamp(Number.isFinite(n) ? n : 0, -100, 100));
  sync.update({ analytics: { momentum: { buckets } } });
}
function commitXgSummaryField(side, field, rawValue){
  if(side !== 'home' && side !== 'away') return;
  if(!['xg', 'bigChances', 'shotsInBox'].includes(field)) return;
  const n = Number(rawValue);
  const base = Number.isFinite(n) ? Math.max(0, n) : 0;
  const val = field === 'xg' ? Math.round(base * 100) / 100 : Math.round(base);
  sync.update({ analytics: { xgSummary: { [side]: { [field]: val } } } });
}
function triggerAnalyticsCard(kind){
  const an = PC.normalizeAnalytics(state.analytics);
  const autoHide = $('#an-auto-hide') ? $('#an-auto-hide').checked : anAutoHidePref();
  const duration = Number($('#an-duration')?.value) || anDurationPref();
  let payload = null;
  let label = '';
  if(kind === 'momentum'){
    payload = { minute: minuteNow(), buckets: an.momentum.buckets };
    label = 'Momentum Bar';
  } else if(kind === 'xgSummary'){
    payload = { minute: minuteNow(), home: an.xgSummary.home, away: an.xgSummary.away };
    label = 'xG & Shot Summary';
  } else if(kind === 'topPerformers'){
    const top = anTopPerformers(an);
    if(!top.length){ toast('No squad players yet — add players in Lineups first.'); return; }
    payload = { minute: minuteNow(), mode: an.motm.mode, manualKeys: an.motm.manualKeys };
    label = an.motm.mode === 'manual' ? 'Top Performers (Manual)' : 'Top Performers / MOTM';
  }
  if(!payload) return;
  showSpotlightTrigger(kind, payload, { autoHide, duration, exclusive: SPOTLIGHT_OVERLAY_KEYS });
  toast(`${label} live on OBS`);
}
function motmOptionsHtml(){
  const opt = (p, s, pool, i) => {
    const k = `${s}:${pool}:${i}`;
    const num = jerseyNum(p, '');
    const label = `${num ? '#' + num + ' ' : ''}${p.name || 'Player ' + (i + 1)}${p.pos ? ' (' + p.pos + ')' : ''}${pool === 'bench' ? ' · Bench' : ''}`;
    return `<option value="${esc(k)}">${esc(label)}</option>`;
  };
  const group = (s, title) => {
    const xi = roster(s), bench = benchRoster(s);
    let h = `<optgroup label="${title}">`;
    h += xi.map((p, i) => opt(p, s, 'xi', i)).join('');
    if(bench.length) h += bench.map((p, i) => opt(p, s, 'bench', i)).join('');
    return h + '</optgroup>';
  };
  return `<option value="">Auto-fill slot</option>` + group('home', 'Home Squad') + group('away', 'Away Squad');
}
function renderAnalyticsPanel(){
  const panel = $('#analytics-cards-panel');
  if(!panel) return;
  const an = PC.normalizeAnalytics(state.analytics);
  const autoEl = $('#an-auto-hide');
  if(autoEl && document.activeElement !== autoEl) autoEl.checked = anAutoHidePref();
  const durEl = $('#an-duration');
  if(durEl){
    if(document.activeElement !== durEl) durEl.value = String(anDurationPref());
    durEl.disabled = !(autoEl ? autoEl.checked : anAutoHidePref());
  }
  const buckets = an.momentum.buckets;
  const countEl = $('#an-mom-count');
  if(countEl && document.activeElement !== countEl) countEl.value = String(buckets.length);
  const grid = $('#an-mom-buckets');
  if(grid){
    const editingInside = !!(document.activeElement && grid.contains(document.activeElement));
    if(grid.dataset.count !== String(buckets.length)){
      if(!editingInside){
        const n = buckets.length;
        grid.innerHTML = buckets.map((v, i) => {
          const s = Math.round((i * 90) / n), e = Math.round(((i + 1) * 90) / n);
          return `<div style="display:flex;align-items:center;gap:6px;padding:4px 7px;border:1px solid rgba(128,128,128,.25);border-radius:8px">
            <span class="tiny mono" style="min-width:44px;font-weight:700">${s}–${e}'</span>
            <input type="range" min="-100" max="100" step="5" value="${v}" data-mom-range="${i}" style="flex:1;min-width:50px" title="Intensity (-100 Away to +100 Home)">
            <input type="number" min="-100" max="100" step="1" value="${v}" data-mom-num="${i}" style="width:58px;min-width:0;padding:3px 4px;text-align:right" title="Bucket intensity">
          </div>`;
        }).join('');
        grid.dataset.count = String(n);
      }
    }
    $$('[data-mom-num]', grid).forEach(el => {
      if(document.activeElement === el) return;
      const i = Number(el.dataset.momNum), v = buckets[i] ?? 0;
      if(el.value !== String(v)) el.value = String(v);
    });
    $$('[data-mom-range]', grid).forEach(el => {
      if(document.activeElement === el) return;
      const i = Number(el.dataset.momRange), v = buckets[i] ?? 0;
      if(el.value !== String(v)) el.value = String(v);
    });
  }
  const xg = an.xgSummary;
  $$('[data-xgs-side][data-xgs-field]', panel).forEach(el => {
    if(document.activeElement === el) return;
    const side = el.dataset.xgsSide, field = el.dataset.xgsField;
    const v = xg[side]?.[field] ?? 0;
    if(el.value !== String(v)) el.value = String(v);
  });
  for(const side of ['home', 'away']){
    const el = $(side === 'home' ? '#an-conv-home' : '#an-conv-away');
    if(!el) continue;
    const goals = Number(state.scores?.[side]) || 0;
    const shots = Number(state.stats?.shots?.[side]) || 0;
    const conv = shots > 0 ? Math.min(100, Math.round((goals / shots) * 100)) : 0;
    const txt = `Conversion: ${conv}% (${goals} goals / ${shots} shots)`;
    if(el.textContent !== txt) el.textContent = txt;
  }
  $$('[data-motm-mode]', panel).forEach(b => b.classList.toggle('active', b.dataset.motmMode === an.motm.mode));
  const manualWrap = $('#an-motm-manual');
  if(manualWrap) manualWrap.style.display = an.motm.mode === 'manual' ? 'block' : 'none';
  const squadSig = ['home', 'away'].map(s => `${s}:` + [...roster(s), ...benchRoster(s)].map(p => `${jerseyNum(p)}:${p.name}:${p.pos}`).join(',')).join('|');
  $$('[data-motm-pick]', panel).forEach(sel => {
    if(sel.dataset.sig !== squadSig && document.activeElement !== sel && !selectDropdownOpen){
      sel.innerHTML = motmOptionsHtml();
      sel.dataset.sig = squadSig;
    }
    const idx = Number(sel.dataset.motmPick);
    const want = an.motm.manualKeys[idx] || '';
    if(document.activeElement !== sel && sel.value !== want) sel.value = want;
  });
  const prev = $('#an-motm-preview');
  if(prev){
    const top = anTopPerformers(an);
    const txt = top.length
      ? `${an.motm.mode === 'auto' ? 'Auto' : 'Selected'}: ${top.map((c, i) => `${i + 1}. ${c.player.name || 'Player'} (${c.stats.rating.toFixed(1)})`).join(' · ')}`
      : 'No squad players yet — add players in the Lineups tab.';
    if(prev.textContent !== txt) prev.textContent = txt;
  }
}
function wireAnalyticsPanel(){
  const panel = $('#analytics-cards-panel');
  if(!panel) return;
  panel.addEventListener('input', (e) => {
    const el = e.target;
    if(!el || el.dataset.momRange == null) return;
    const i = Number(el.dataset.momRange);
    const paired = panel.querySelector(`[data-mom-num="${i}"]`);
    if(paired) paired.value = el.value;
  });
  panel.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-motm-mode]');
    if(modeBtn){
      const mode = modeBtn.dataset.motmMode === 'manual' ? 'manual' : 'auto';
      const an = PC.normalizeAnalytics(state.analytics);
      let manualKeys = an.motm.manualKeys.slice(0, 3);
      while(manualKeys.length < 3) manualKeys.push('');
      if(mode === 'manual'){
        const autoTop = PC.rankTopPerformers(anCandidates(), { mode: 'auto', manualKeys: [] });
        manualKeys = manualKeys.map((k, i) => k || (autoTop[i] ? autoTop[i].key : ''));
      }
      sync.update({ analytics: { motm: { mode, manualKeys } } });
      renderAnalyticsPanel();
      return;
    }
    if(e.target.closest('#an-mom-zero')){
      const an = PC.normalizeAnalytics(state.analytics);
      sync.update({ analytics: { momentum: { buckets: an.momentum.buckets.map(() => 0) } } });
      renderAnalyticsPanel();
      return;
    }
    if(e.target.closest('#an-xg-auto')){
      const sumXg = (s) => [...roster(s), ...benchRoster(s)].reduce((acc, p) => acc + (Number(p.stats?.xg) || 0), 0);
      const hx = Math.round(sumXg('home') * 100) / 100, ax = Math.round(sumXg('away') * 100) / 100;
      sync.update({ analytics: { xgSummary: { home: { xg: hx }, away: { xg: ax } } } });
      renderAnalyticsPanel();
      toast(`Squad xG applied: Home ${hx.toFixed(2)} · Away ${ax.toFixed(2)}`);
      return;
    }
    if(e.target.closest('#an-show-momentum')){ triggerAnalyticsCard('momentum'); return; }
    if(e.target.closest('#an-hide-momentum')){ hideSpotlightTrigger('momentum'); return; }
    if(e.target.closest('#an-show-xg')){ triggerAnalyticsCard('xgSummary'); return; }
    if(e.target.closest('#an-hide-xg')){ hideSpotlightTrigger('xgSummary'); return; }
    if(e.target.closest('#an-show-top')){ triggerAnalyticsCard('topPerformers'); return; }
    if(e.target.closest('#an-hide-top')){ hideSpotlightTrigger('topPerformers'); }
  });
  panel.addEventListener('change', (e) => {
    const el = e.target;
    if(!el) return;
    if(el.dataset.momNum != null || el.dataset.momRange != null){
      const i = Number(el.dataset.momNum != null ? el.dataset.momNum : el.dataset.momRange);
      commitMomentumBucket(i, el.value);
      renderAnalyticsPanel();
      return;
    }
    if(el.dataset.xgsSide && el.dataset.xgsField){
      commitXgSummaryField(el.dataset.xgsSide, el.dataset.xgsField, el.value);
      renderAnalyticsPanel();
      return;
    }
    if(el.id === 'an-mom-count'){
      const nextCount = Math.round(clamp(Number(el.value) || 8, 6, 10));
      const an = PC.normalizeAnalytics(state.analytics);
      const cur = an.momentum.buckets.slice();
      const next = cur.slice(0, nextCount);
      while(next.length < nextCount) next.push(0);
      sync.update({ analytics: { momentum: { buckets: next } } });
      renderAnalyticsPanel();
      return;
    }
    if(el.dataset.motmPick != null){
      const idx = Number(el.dataset.motmPick);
      const an = PC.normalizeAnalytics(state.analytics);
      const manualKeys = an.motm.manualKeys.slice(0, 3);
      while(manualKeys.length < 3) manualKeys.push('');
      manualKeys[idx] = String(el.value || '');
      sync.update({ analytics: { motm: { mode: 'manual', manualKeys } } });
      renderAnalyticsPanel();
      return;
    }
    if(el.id === 'an-auto-hide'){
      try { localStorage.setItem('pitchcast-an-autohide', el.checked ? '1' : '0'); } catch {}
      renderAnalyticsPanel();
      return;
    }
    if(el.id === 'an-duration'){
      try { localStorage.setItem('pitchcast-an-duration', String(Number(el.value) || 15000)); } catch {}
      renderAnalyticsPanel();
    }
  });
}
function renderPlayerStatsPanel(){
  const panel = $('#player-stats-panel');
  if(!panel) return;
  $$('[data-ps-side]', panel).forEach(b => b.classList.toggle('active', b.dataset.psSide === psSide));
  const autoEl = $('#ps-auto-hide');
  if(autoEl && document.activeElement !== autoEl) autoEl.checked = psAutoHidePref();
  const durEl = $('#ps-duration');
  if(durEl){
    if(document.activeElement !== durEl) durEl.value = String(psDurationPref());
    durEl.disabled = !(autoEl ? autoEl.checked : psAutoHidePref());
  }
  const entry = psEntry();
  const select = $('#ps-player-select');
  if(select){
    const s = psSide;
    const xi = roster(s), bench = benchRoster(s);
    const sig = s + '|' + xi.map(p => `${jerseyNum(p)}:${p.name}:${p.pos}`).join(',') + '|' + bench.map(p => `${jerseyNum(p)}:${p.name}:${p.pos}`).join(',');
    if(select.dataset.sig !== sig && document.activeElement !== select && !selectDropdownOpen){
      select.innerHTML = psPlayerOptionsHtml(s);
      select.dataset.sig = sig;
    }
    const want = entry ? `${entry.pool}:${entry.index}` : '';
    if(document.activeElement !== select && select.value !== want) select.value = want;
  }
  const summary = $('#ps-player-summary');
  if(summary){
    const txt = entry
      ? (() => {
          const p = entry.player, st = PC.normalizePlayerStats(p.stats);
          return `${psSide === 'away' ? 'Away' : 'Home'} · ${entry.pool === 'xi' ? 'XI' : 'Bench'} · #${jerseyNum(p, '-')} ${p.name || 'Player'} (${p.pos || '—'}) · Pass ${PC.playerPassPct(st)}% · Rating ${st.rating}`;
        })()
      : 'No players in this squad yet — add players in the Lineups tab.';
    if(summary.textContent !== txt) summary.textContent = txt;
  }
  const grid = $('#ps-stats-grid');
  if(grid){
    if(grid.dataset.built !== '1'){
      grid.innerHTML = PLAYER_STAT_FIELDS.map(([key, label, step, max]) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 7px;border:1px solid rgba(128,128,128,.25);border-radius:8px">
        <span style="font-size:11px;font-weight:700;min-width:0">${esc(label)}</span>
        <span style="display:flex;align-items:center;gap:4px;flex-shrink:0">
          <input type="number" min="0"${max != null ? ` max="${max}"` : ''} step="${step}" data-pstat="${key}" value="0" style="width:62px;min-width:0;padding:3px 5px;text-align:right">
          <button type="button" class="btn sm" data-pstat-inc="${key}" title="+1 ${esc(label)}" style="padding:3px 6px;min-width:28px">+1</button>
        </span>
      </div>`).join('');
      grid.dataset.built = '1';
    }
    const st = PC.normalizePlayerStats(entry?.player?.stats);
    $$('[data-pstat]', grid).forEach(el => {
      if(document.activeElement === el) return;
      const v = st[el.dataset.pstat] ?? 0;
      if(el.value !== String(v)) el.value = String(v);
    });
  }
  renderComparePanelControls();
  renderAnalyticsPanel();
}
function wirePlayerStatsPanel(){
  const panel = $('#player-stats-panel');
  if(!panel) return;
  panel.addEventListener('click', (e) => {
    const sideBtn = e.target.closest('[data-ps-side]');
    if(sideBtn){
      psSide = sideBtn.dataset.psSide === 'away' ? 'away' : 'home';
      psEntry();
      renderPlayerStatsPanel();
      return;
    }
    const incBtn = e.target.closest('[data-pstat-inc]');
    if(incBtn){
      const entry = psEntry();
      const key = incBtn.dataset.pstatInc;
      if(entry && key){
        const next = (Number(entry.player.stats?.[key]) || 0) + 1;
        updatePlayerStatValue(entry.side, entry.pool, entry.index, key, next);
        renderPlayerStatsPanel();
      }
      return;
    }
    if(e.target.closest('#ps-trigger-card')){ triggerPlayerCard(); return; }
    if(e.target.closest('#ps-hide-card')){ hideSpotlightTrigger('playerCard'); return; }
    if(e.target.closest('#pc-show-compare')){ triggerPlayerCompare(); return; }
    if(e.target.closest('#pc-hide-compare')){ hideSpotlightTrigger('playerCompare'); }
  });
  panel.addEventListener('change', (e) => {
    const el = e.target;
    if(!el) return;
    if(el.id === 'ps-player-select'){
      psSelectedKey[psSide] = el.value;
      renderPlayerStatsPanel();
      return;
    }
    if(el.dataset?.pstat){
      const entry = psEntry();
      if(entry) updatePlayerStatValue(entry.side, entry.pool, entry.index, el.dataset.pstat, el.value);
      renderPlayerStatsPanel();
      return;
    }
    if(el.id === 'ps-auto-hide'){
      try { localStorage.setItem('pitchcast-ps-autohide', el.checked ? '1' : '0'); } catch {}
      renderPlayerStatsPanel();
      return;
    }
    if(el.id === 'ps-duration'){
      try { localStorage.setItem('pitchcast-ps-duration', String(Number(el.value) || 10000)); } catch {}
      renderPlayerStatsPanel();
      return;
    }
    if(el.id === 'pc-home-select' || el.id === 'pc-away-select'){
      const side = el.id === 'pc-home-select' ? 'home' : 'away';
      cmpSelectedKey[side] = el.value;
      renderComparePanelControls();
      return;
    }
    if(el.id === 'pc-auto-hide'){
      try { localStorage.setItem('pitchcast-pc-autohide', el.checked ? '1' : '0'); } catch {}
      renderComparePanelControls();
      return;
    }
    if(el.id === 'pc-duration'){
      try { localStorage.setItem('pitchcast-pc-duration', String(Number(el.value) || 10000)); } catch {}
      renderComparePanelControls();
    }
  });
}
function wireAutoHideTimers(){
  ['goal','card','sub','lowerThird','wipe'].forEach(key=>{
    const el = $(`#ah-${key}`);
    if(!el) return;
    const durations = loadAutoHideDurations();
    el.value = String(Math.round((durations[key] || EVENT_AUTOHIDE_DEFAULTS[key]) / 1000));
    el.addEventListener('change', ()=>{
      const next = loadAutoHideDurations();
      const v = Math.max(1, Math.min(60, Math.round(Number(el.value) || EVENT_AUTOHIDE_DEFAULTS[key] / 1000)));
      el.value = String(v);
      next[key] = v * 1000;
      saveAutoHideDurations(next);
      syncPresetsToServer({ autoHideDurations: next });
    });
  });
}

const DIRECTOR_EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const CLOCK_ONLY_KEYS = new Set(['serverNow', 'clockSeconds', 'clockSec', 'clockBaseSec', 'clockBaseSeconds', 'clockStartedAt', 'clockRunning', 'updatedAt']);
let selectDropdownOpen = false;
let pointerDownActive = false;
let pendingEditorRefresh = false;
let nonClockSignature = null;

function focusedDirectorEditor() {
  const active = document.activeElement;
  return active && DIRECTOR_EDITABLE_TAGS.has(active.tagName) && active.closest?.('#app') ? active : null;
}
function directorEditorBusy() {
  // Native <select> popups can outlive/blur focus on some platforms, so track
  // pointerdown on <select> and mid-click interaction in addition to focus.
  return selectDropdownOpen || pointerDownActive || !!focusedDirectorEditor();
}
function directorStateSignature() {
  try {
    return JSON.stringify(state, (key, value) => CLOCK_ONLY_KEYS.has(key) ? undefined : value);
  } catch { return null; }
}
function renderClockOnly() {
  // Clock ticks must only touch text nodes — never rebuild form tabs or the
  // live preview iframe (#mini-obs-preview manages its own DOM clock).
  const sec = getLiveClockSec();
  const text = fmtClock(sec);
  const el = $('#director-preview .mini-clock span:not(.mini-extra)');
  if (el && el.textContent !== text) el.textContent = text;
  const extra = $('#director-preview .mini-extra');
  const extraText = state.stoppageTime ? `+${state.stoppageTime}'` : '';
  if (extra && extra.textContent !== extraText) extra.textContent = extraText;
  const clockInput = $('#clock');
  if (clockInput && document.activeElement !== clockInput && String(clockInput.value) !== String(Math.floor(sec))) {
    clockInput.value = Math.floor(sec);
  }
}
function renderLineupRows() {
  $$('[data-lineup]').forEach(container=>{
    const side=container.dataset.lineup;
    const players=roster(side);
    container.innerHTML=players.map((p,i)=>`<div class="player-row" style="grid-template-columns:32px minmax(0,1fr) 76px minmax(0,1fr) 26px 26px 26px;gap:4px">
      <input class="num" type="text" inputmode="numeric" maxlength="3" data-player="${side}" data-index="${i}" data-key="num" value="${esc(jerseyNum(p, ''))}" placeholder="#">
      <input data-player="${side}" data-index="${i}" data-key="name" value="${esc(p.name||'')}" placeholder="Player name">
      <select data-player="${side}" data-index="${i}" data-key="pos" title="Position">${positionOptions(p.pos||'CM')}</select>
      <input data-player="${side}" data-index="${i}" data-key="photo" value="${esc(p.photo||'')}" placeholder="Photo URL (optional)" title="Photo URL">
      <button class="btn sm" data-upload-player="${side}" data-index="${i}" title="Upload player photo" style="padding:0;width:28px;height:30px">📁</button>
      <button class="btn sm ${p.captain?'active':''}" data-captain="${side}" data-index="${i}" title="Captain" style="padding:0;width:28px;height:30px">★</button>
      <button class="remove" data-remove-player="${side}" data-index="${i}">×</button>
    </div>`).join('') || '<div class="tiny muted" style="margin-bottom:8px">No XI players yet.</div>';
  });
  $$('[data-bench]').forEach(container=>{
    const side=container.dataset.bench;
    const players=benchRoster(side);
    container.innerHTML=players.map((p,i)=>`<div class="player-row" style="grid-template-columns:32px minmax(0,1fr) 76px 26px 26px;gap:4px">
      <input class="num" type="text" inputmode="numeric" maxlength="3" data-bench-player="${side}" data-index="${i}" data-key="num" value="${esc(jerseyNum(p, ''))}" placeholder="#">
      <input data-bench-player="${side}" data-index="${i}" data-key="name" value="${esc(p.name||'')}" placeholder="Bench player name">
      <select data-bench-player="${side}" data-index="${i}" data-key="pos" title="Position">${positionOptions(p.pos||'CM')}</select>
      <button class="btn sm" data-upload-bench="${side}" data-index="${i}" title="Upload bench player photo" style="padding:0;width:28px;height:30px">📁</button>
      <button class="remove" data-remove-bench="${side}" data-index="${i}">×</button>
    </div>`).join('') || '<div class="tiny muted" style="margin-bottom:8px">No bench players yet.</div>';
  });
}
function flushPendingEditorRefresh() {
  if (!pendingEditorRefresh || directorEditorBusy()) return;
  pendingEditorRefresh = false;
  renderLineupRows();
  renderStandingsEditor();
}

function renderDirector(){
  applySkin();
  const preview=$('#director-preview');
  if(preview){
    preview.innerHTML=`<div class="mini-scorebug">
      <div class="mini-team">${badge('home','mini-badge')}<span class="mini-code">${esc(abbrev('home'))}</span></div>
      <div class="mini-score"><span>${esc(state.scores?.home??0)}</span><span class="muted">-</span><span>${esc(state.scores?.away??0)}</span></div>
      <div class="mini-team away">${badge('away','mini-badge')}<span class="mini-code">${esc(abbrev('away'))}</span></div>
      <div class="mini-clock"><small>${esc(state.period)}</small><span>${fmtClock(state.clockSeconds)}</span><span class="mini-extra">${state.stoppageTime?`+${state.stoppageTime}'`:''}</span></div>
    </div>`;
  }
  $$('[data-team]').forEach(el=>{
    if(document.activeElement===el) return;
    const side=el.dataset.team,key=el.dataset.key;
    if(key==='teamNames'||key==='abbreviations') el.value=state[key]?.[side]??'';
    else if(key==='primary'||key==='secondary') el.value=kit(side)[key]||'#000000';
    else if(key==='logo') el.value=state.logos?.[side]??'';
  });
  const set=(sel,val)=>{const el=$(sel); if(el && document.activeElement!==el) el.value=val;};
  set('#score-home',state.scores?.home??0); set('#score-away',state.scores?.away??0);
  set('#clock',state.clockSeconds??0); set('#stoppage',state.stoppageTime??0);
  set('#added-time-input', Math.max(1, Math.min(15, Math.floor(Number(state.addedTime) || 1))));
  const aggPrev = $('#agg-preview');
  if (aggPrev) {
    const agg = state.aggregate || {};
    const liveH = (Number(state.scores?.home) || 0) + (Number(agg.home) || 0);
    const liveA = (Number(state.scores?.away) || 0) + (Number(agg.away) || 0);
    aggPrev.textContent = `Live AGG: ${liveH} – ${liveA}`;
  }
  const period=$('#period'); if(period && document.activeElement!==period) period.value=state.period||'1ST';
  const fh=$('#formation-home'),fa=$('#formation-away');
  if(fh) fh.value=formationFor('home');
  if(fa) fa.value=formationFor('away');
  const patternH=$('#kit-pattern-home'),patternA=$('#kit-pattern-away');
  if(patternH) patternH.value=patternFor('home');
  if(patternA) patternA.value=patternFor('away');
  const managerH=$('#manager-home'),managerA=$('#manager-away');
  if(managerH && document.activeElement!==managerH) managerH.value=managerName('home');
  if(managerA && document.activeElement!==managerA) managerA.value=managerName('away');
  const stingerH=$('#goal-stinger-home'),stingerA=$('#goal-stinger-away');
  if(stingerH && document.activeElement!==stingerH) stingerH.value=state.eventAssets?.goalStinger?.home||'';
  if(stingerA && document.activeElement!==stingerA) stingerA.value=state.eventAssets?.goalStinger?.away||'';
  const tr1=$('#ticker-row1'); if(tr1 && document.activeElement!==tr1) tr1.value=state.ticker?.row1||'';
  const tr2=$('#ticker-row2'); if(tr2 && document.activeElement!==tr2) tr2.value=state.ticker?.row2||'';
  const tr3=$('#ticker-row3'); if(tr3 && document.activeElement!==tr3) tr3.value=state.ticker?.row3||'';
  const tScroll=$('#ticker-scroll-chk'); if(tScroll && document.activeElement!==tScroll) tScroll.checked = state.ticker?.scroll !== false;
  const matchTickerBtn=$('#toggle-match-ticker'); if(matchTickerBtn){ const on=!!state.ticker?.matchEnabled; matchTickerBtn.textContent=on?'Match Ticker: On':'Match Ticker: Off'; matchTickerBtn.classList.toggle('primary',on); }
  const tCustom=$('#ticker-custom-text'); if(tCustom && document.activeElement!==tCustom) tCustom.value = state.ticker?.customText || '';
  const sfx = state.sfx || {};
  const sfxEn=$('#sfx-enabled'); if(sfxEn) sfxEn.checked = !!sfx.enabled;
  const sfxVol=$('#sfx-volume'); if(sfxVol && document.activeElement!==sfxVol) sfxVol.value = Math.round(Math.max(0,Math.min(1,Number(sfx.volume ?? 0.65)))*100);
  const sfxVolVal=$('#sfx-volume-val'); if(sfxVolVal) sfxVolVal.textContent = `${Math.round(Math.max(0,Math.min(1,Number(sfx.volume ?? 0.65)))*100)}%`;
  [['#sfx-goal-url','goalUrl'],['#sfx-card-url','cardUrl'],['#sfx-whistle-url','whistleUrl'],['#sfx-wipe-url','wipeUrl']].forEach(([sel,key])=>{ const el=$(sel); if(el && document.activeElement!==el) el.value = String(sfx[key]||''); });
  const tStatus=$('#ticker-status'); if(tStatus) tStatus.textContent=(state.ticker?.visible||state.activeOverlays?.ticker)?'Currently visible on output.':'Currently hidden.';
  if (focusedDirectorEditor()?.closest('#standings-editor')) pendingEditorRefresh = true;
  else renderStandingsEditor();
  const assetSet=(sel,val)=>{const el=$(sel); if(el && document.activeElement!==el) el.value=val||'';};
  assetSet('#asset-home-logo',state.logos?.home);
  assetSet('#asset-away-logo',state.logos?.away);
  assetSet('#asset-competition-logo',state.assetsConfig?.channelLogoUrl||state.eventAssets?.competitionLogo);
  assetSet('#asset-goal-home',state.eventAssets?.goalStinger?.home);
  assetSet('#asset-goal-away',state.eventAssets?.goalStinger?.away);
  const sb=sponsorBugConfig();
  assetSet('#asset-sponsor-url',sb.url);
  const sbPos=$('#sponsor-bug-position'); if(sbPos && document.activeElement!==sbPos) sbPos.value=sb.position;
  const sbScale=$('#sponsor-bug-scale'); if(sbScale && document.activeElement!==sbScale) sbScale.value=sb.scale;
  const sbVal=$('#sponsor-bug-scale-val'); if(sbVal) sbVal.textContent=`${Math.round(sb.scale)}%`;
  const sbToggle=$('#sponsor-bug-toggle');
  if(sbToggle){ sbToggle.textContent=sb.visible?'Hide sponsor bug':'Show sponsor bug'; sbToggle.disabled=!sb.url; }
  const sbPreview=$('#sponsor-preview');
  if(sbPreview && sbPreview.dataset.url!==(sb.url||'')){
    sbPreview.dataset.url=sb.url||'';
    sbPreview.innerHTML=sb.url?mediaLayer(sb.url,'sponsor-preview-media'):'<span class="empty">No sponsor bug assigned yet.</span>';
  }
  const showModeSel=$('#show-mode-select'); if(showModeSel && document.activeElement!==showModeSel) showModeSel.value=['pre','post'].includes(state.showMode?.active)?state.showMode.active:'off';
  const showModeSub=$('#show-mode-subtitle'); if(showModeSub && document.activeElement!==showModeSub) showModeSub.value=String(state.showMode?.subtitle||'');
  renderSponsorsUI();
  renderPresetList();
  const pens=penaltiesState();
  const penView=computePenaltyStatus(pens);
  [['pen-home','home'],['pen-away','away'],['pen-round','round']].forEach(([id,key])=>{
    const el=$('#'+id);
    const value=key==='home'?penView.hScore:key==='away'?penView.aScore:penView.round;
    if(el && document.activeElement!==el) el.value=value;
  });
  const penStateKey=`${penView.hScore}:${penView.aScore}:${penView.hTaken}:${penView.aTaken}:${penView.isSudden?'sd':'bo5'}:${penView.winner||''}:${pens.turn||'home'}`;
  const defaultPenMsg = penView.winner
    ? `${abbrev(penView.winner)} wins ${penView.hScore}–${penView.aScore}.`
    : (penView.isSudden
      ? `Sudden death · round ${penView.round} · ${abbrev(pens.turn||'home')} to kick.`
      : `Best of 5 · round ${penView.round} · ${abbrev(pens.turn||'home')} to kick.`);
  $$('#pen-status,[data-pen-status]').forEach(el=>{
    if(el.dataset.state!==penStateKey){ el.dataset.state=penStateKey; penStatusNote=''; el.textContent=defaultPenMsg; }
    else if(!penStatusNote && el.textContent!==defaultPenMsg){ el.textContent=defaultPenMsg; }
  });
  const barOn = !!(state.penalties?.visible || state.activeOverlayTriggers?.penalties);
  $$('#pen-bar-state,[data-pen-bar-state]').forEach(el=>{ el.textContent=barOn?'Bar ON':'Bar OFF'; });
  const undoBtn = $('#match-undo-btn');
  if(undoBtn){
    const hasUndo = (Array.isArray(state.eventLog) ? state.eventLog : []).some(e => ['goal','yellow','red','sub'].includes(e?.type));
    undoBtn.disabled = !hasUndo;
    undoBtn.classList.toggle('muted', !hasUndo);
    undoBtn.title = hasUndo ? 'Undo the most recent goal, card, or sub' : 'No goal, card, or sub to undo';
  }
  $$('[data-lineup-view]').forEach(b=>b.classList.toggle('active',b.dataset.lineupView===(state.lineupView||'home')));
  const lcs=$('#lineup-card-style'); if(lcs && document.activeElement!==lcs) lcs.value=state.lineupCardStyle==='jerseys'?'jerseys':'cards';
  const ldm=$('#lineup-display-mode'); if(ldm && document.activeElement!==ldm) ldm.value=state.lineupDisplayMode==='showcase'?'showcase':'wave';
  const ls = state.lineupDisplayMode==='showcase' ? 'showcase' : 'pitch';
  $$('[data-lineup-style]').forEach(b=>b.classList.toggle('active', b.dataset.lineupStyle===ls));
  const autoUpdate=$('#auto-update-lineup'); if(autoUpdate) autoUpdate.checked=state.autoUpdateLineup!==false;
  const autoStats=$('#auto-stats-goal'); if(autoStats) autoStats.checked=state.autoStatsOnGoal!==false;
  $$('[data-stat]').forEach(el=>{ const v=state.stats?.[el.dataset.stat]?.[el.dataset.side]; if(document.activeElement!==el) el.value=v??0; });
  renderPlayerStatsPanel();
  if (directorEditorBusy()) {
    // An input/textarea/select (or an open select dropdown) owns the user's
    // focus; never replace the Lineups/Squad DOM via innerHTML.
    pendingEditorRefresh = true;
  } else {
    renderLineupRows();
    pendingEditorRefresh = false;
  }
  renderEventLog();
  renderLineupBuilder();
  const clockToggle=$('#clock-toggle'); if(clockToggle) clockToggle.textContent=state.clockRunning?'Pause':'Start';
  const sbState=$('#scorebug-state'); if(sbState) sbState.textContent=state.activeOverlayTriggers?.scoreboard===false?'OFF':'ON';
  $$('.skin-btn').forEach(b=>b.classList.toggle('active',b.dataset.skin===(state.activeTheme||'pl')));
  const skinMap=[['skin-bg','bg'],['skin-fg','fg'],['skin-accent','accent'],['skin-accent2','accent2']];
  skinMap.forEach(([id,key])=>{
    const el=$('#'+id); if(!el||document.activeElement===el) return;
    const current=state.skin?.[key]||el.value;
    if(/^#[0-9a-f]{6}$/i.test(current)) el.value=current;
  });
  const cornerEl=$('#skin-corner'); if(cornerEl && document.activeElement!==cornerEl) cornerEl.value=state.skin?.corner||'modern';
  const motionEl=$('#skin-motion'); if(motionEl && document.activeElement!==motionEl) motionEl.value=state.skin?.motion||'balanced';
  const evLabels = currentEventLabels();
  const evPreset = PC.eventLabelPresetKey(state.customVars);
  $$('[data-event-label-preset]').forEach(b=>b.classList.toggle('active', b.dataset.eventLabelPreset===evPreset));
  $$('[data-event-label]').forEach(el=>{ if(document.activeElement!==el) el.value=evLabels[el.dataset.eventLabel]||''; });
}

/* ============================================================
   MATCH EVENT LOG + ONE-CLICK UNDO
   ============================================================ */
const EVENT_LOG_TYPES = ['goal','yellow','red','doubleYellow','sub','offside'];
function eventLogPlayer(p){
  if(!p) return null;
  if(typeof p === 'string') return { num:'', name:p };
  return { num:String(p.num ?? p.number ?? ''), name:String(p.name ?? ''), pos:String(p.pos ?? p.position ?? '') };
}
function captureEventSnapshot(type,s){
  const snap = { at:Date.now() };
  if(type === 'goal'){
    snap.scores = { ...(state.scores || {home:0,away:0}) };
    snap.stats = {
      shots: { ...(state.stats?.shots || {home:0,away:0}) },
      shotsOnTarget: { ...(state.stats?.shotsOnTarget || {home:0,away:0}) },
      sot: { ...(state.stats?.sot || state.stats?.shotsOnTarget || {home:0,away:0}) },
    };
  }
  if(['yellow','red','doubleYellow','sub'].includes(type)){
    snap.xi = roster(s).map(p=>({...p}));
    snap.bench = benchRoster(s).map(p=>({...p}));
    snap.redCards = { ...(state.redCards || {home:0,away:0}) };
    snap.stats = {
      yellowCards: { ...(state.stats?.yellowCards || {home:0,away:0}) },
      redCards: { ...(state.stats?.redCards || {home:0,away:0}) },
    };
  }
  return snap;
}
function logMatchEvent(type,side,player,detail,snapshot){
  const kind = EVENT_LOG_TYPES.includes(type) ? type : 'offside';
  const s = side === 'away' ? 'away' : 'home';
  const entry = {
    id:`ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,
    type:kind,
    side:s,
    minute:minuteNow(),
    player:eventLogPlayer(player),
    detail:String(detail ?? ''),
    snapshot:snapshot || {},
  };
  const eventLog = [entry, ...(Array.isArray(state.eventLog) ? state.eventLog : [])].slice(0,40);
  sync.update({ eventLog });
  return entry;
}
function undoLastEvent(){
  const log = Array.isArray(state.eventLog) ? state.eventLog : [];
  const undoable = new Set(['goal','yellow','red','sub']);
  const idx = log.findIndex(e => undoable.has(e?.type));
  if(idx < 0){ toast('No goal, card, or sub to undo.'); return; }
  const entry = log[idx];
  const snap = isObj(entry.snapshot) ? entry.snapshot : {};
  const nextLog = log.slice();
  nextLog.splice(idx, 1);
  const patch = { eventLog: nextLog };
  if(entry.type === 'goal'){
    if(isObj(snap.scores)) patch.scores = { ...(state.scores||{}), ...snap.scores };
    if(isObj(snap.stats)){
      patch.stats = {
        ...(state.stats||{}),
        shots: { ...(state.stats?.shots||{}), ...(snap.stats.shots||{}) },
        shotsOnTarget: { ...(state.stats?.shotsOnTarget||{}), ...(snap.stats.shotsOnTarget||{}) },
        sot: { ...(state.stats?.sot||state.stats?.shotsOnTarget||{}), ...(snap.stats.sot||{}) },
      };
    }
  }
  if(['yellow','red','sub'].includes(entry.type) && Array.isArray(snap.xi)){
    const side = entry.side === 'away' ? 'away' : 'home';
    const xi = snap.xi.map(p=>({...p}));
    const bench = Array.isArray(snap.bench) ? snap.bench.map(p=>({...p})) : benchRoster(side);
    patch[side] = { ...(state[side]||{}), xi, bench };
    patch.lineups = { ...(state.lineups||{}), [side]: xi.map(legacyPlayer) };
    patch.bench = { ...(state.bench||{}), [side]: bench.map(legacyPlayer) };
    if(isObj(snap.redCards)) patch.redCards = { ...(state.redCards||{home:0,away:0}), ...snap.redCards };
    if(isObj(snap.stats)){
      patch.stats = {
        ...(state.stats||{}),
        yellowCards: { ...(state.stats?.yellowCards||{home:0,away:0}), ...(snap.stats.yellowCards||{}) },
        redCards: { ...(state.stats?.redCards||{home:0,away:0}), ...(snap.stats.redCards||{}) },
      };
    }
  }
  // Clear matching active event overlay if it corresponds to the undone event.
  const triggers = { ...(state.activeOverlayTriggers||{}) };
  const overlays = { ...(state.activeOverlays||{}) };
  const active = isObj(triggers.goal) ? { key:'goal', t:triggers.goal } : isObj(triggers.card) ? { key:'card', t:triggers.card } : isObj(triggers.substitution) ? { key:'substitution', t:triggers.substitution } : null;
  const activeType = active?.key === 'goal' ? 'goal' : active?.key === 'card' ? (active.t?.type === 'red' ? 'red' : 'yellow') : active?.key === 'substitution' ? 'sub' : null;
  const sameSide = !active || !active.t?.side || active.t.side === entry.side;
  const sameMinute = !active || !active.t?.minute || !entry.minute || String(active.t.minute) === String(entry.minute);
  const samePlayer = !active || !active.t?.player?.name || !entry.player?.name || String(active.t.player.name) === String(entry.player.name);
  if(active && activeType === entry.type && sameSide && (samePlayer || sameMinute)){
    triggers[active.key] = null;
    patch.activeOverlay = null;
    overlays.eventBanner = null;
  }
  patch.activeOverlayTriggers = triggers;
  patch.activeOverlays = overlays;
  sync.update(patch);
  const label = {goal:'Goal',yellow:'Yellow Card',red:'Red Card',sub:'Sub'}[entry.type] || 'Event';
  const sideLabel = entry.side === 'away' ? 'Away' : 'Home';
  const minute = entry.minute ? `${entry.minute} ` : '';
  toast(`Undid ${minute}${label} — ${sideLabel}`);
}
function clearEventLog(){
  if(!(Array.isArray(state.eventLog) && state.eventLog.length)){ toast('Event log is already empty.'); return; }
  sync.update({ eventLog: [] });
  toast('Match event log cleared.');
}
function renderEventLog(){
  const box = $('#event-log-list'); if(!box) return;
  const log = Array.isArray(state.eventLog) ? state.eventLog : [];
  if(!log.length){ box.innerHTML = '<div class="event-log-empty">No events yet. Trigger a goal, card, sub or offside to build the match log.</div>'; return; }
  box.innerHTML = log.map(e=>{
    const type = EVENT_LOG_TYPES.includes(e.type) ? e.type : 'offside';
    const label = {goal:'GOAL',yellow:'YELLOW',red:'RED',doubleYellow:'2ND YELLOW',sub:'SUB',offside:'OFFSIDE'}[type];
    const code = abbrev(e.side);
    const name = e.player?.name || '—';
    const detail = e.detail ? ` · ${esc(e.detail)}` : '';
    return `<div class="event-log-row type-${type}">
      <span class="el-time">${esc(e.minute||minuteNow())}</span>
      <span class="el-type">${label}</span>
      <span class="el-code">${esc(code)}</span>
      <span class="el-player">${esc(name)}${detail}</span>
    </div>`;
  }).join('');
}

/* ============================================================
   EVENT LABEL PRESETS (English / ਪੰਜਾਬੀ / हिन्दी)
   ============================================================ */
function currentEventLabels(){
  return PC.eventLabelsFromState(state.customVars);
}
function eventLabelStatePatch(labels){
  // customVars is accepted verbatim by server.js normalization and synced to
  // every surface; mirror the three legacy customLabels keys used by overlays.
  return {
    customVars: { ...(state.customVars || {}), ...PC.eventLabelVarsPatch(PC.eventLabelPresetKey(state.customVars), labels) },
    customLabels: {
      ...(state.customLabels || {}),
      goal: labels.goal,
      card: labels.yellowCard,
      sub: labels.substitution,
    },
  };
}
function applyEventLabelPreset(presetKey){
  const preset = PC.EVENT_LABEL_PRESETS[presetKey];
  if(!preset) return;
  const labels = { ...preset.labels };
  sync.update(eventLabelStatePatch(labels));
  document.documentElement.lang = preset.lang;
  document.body.dataset.broadcastLang = preset.lang;
  $$('[data-event-label-preset]').forEach(b => b.classList.toggle('active', b.dataset.eventLabelPreset === presetKey));
  $$('[data-event-label]').forEach(el => {
    if(document.activeElement !== el) el.value = labels[el.dataset.eventLabel] || '';
  });
  toast(`Event labels set to ${preset.name}`);
}
function commitEventLabelField(el){
  const key = el?.dataset?.eventLabel;
  if(!key || !PC.EVENT_LABEL_KEYS.includes(key)) return;
  const labels = currentEventLabels();
  labels[key] = String(el.value || '').trim().slice(0, 60) || PC.EVENT_LABEL_PRESETS.en.labels[key];
  sync.update(eventLabelStatePatch(labels));
}

/* ============================================================
   EVENT TRIGGERS
   ============================================================ */
function triggerGoal(side,player={num:'',name:'Goal scorer'},assist=''){
  const evLabels = currentEventLabels();
  const s = side === 'away' ? 'away' : 'home';
  const snapshot = captureEventSnapshot('goal', s);
  const patch = {};
  if(state.autoStatsOnGoal !== false){
    const curShots = Number(state.stats?.shots?.[s]||0);
    const curSot = Number(state.stats?.shotsOnTarget?.[s]||state.stats?.sot?.[s]||0);
    snapshot.stats = {
      shots: { ...(state.stats?.shots || {home:0,away:0}) },
      shotsOnTarget: { ...(state.stats?.shotsOnTarget || {home:0,away:0}) },
      sot: { ...(state.stats?.sot || state.stats?.shotsOnTarget || {home:0,away:0}) },
    };
    patch.stats = {
      shots: { [s]: curShots + 1 },
      shotsOnTarget: { [s]: curSot + 1 },
      sot: { [s]: curSot + 1 }
    };
  }
  // Score is operator-controlled only; the goal graphic never mutates it.
  sync.trigger({type:'goal',overlay:'goal',side:s,player,assist,minute:minuteNow(),label:evLabels.goal,eventLabels:evLabels,duration:autoHideDurationMs('goal'),...patch});
  if(Object.keys(patch).length) sync.update(patch);
  activateCardProgress('goal');
  logMatchEvent('goal', s, player, assist ? `Assist: ${assist}` : `${evLabels.goal} · ${s==='home'?'Home':'Away'}`, snapshot);
  obsBridgeOnGoal();
}
function triggerCard(side,type,player={num:'',name:'Player'},reason){
  const evLabels = currentEventLabels();
  const s = side === 'away' ? 'away' : 'home';
  const why=reason||(type==='red'?'Sending off':'Caution');
  const secondYellow=/2nd\s*yellow|second\s*yellow/i.test(why);
  const logType = secondYellow ? 'doubleYellow' : (type === 'red' ? 'red' : 'yellow');
  const snapshot = captureEventSnapshot(logType, s);
  sync.trigger({type:'card',overlay:'card',side:s,type,player,reason:why,secondYellow,minute:minuteNow(),label:type==='red'?evLabels.redCard:evLabels.yellowCard,eventLabels:evLabels,duration:autoHideDurationMs('card')});
  activateCardProgress('card', type === 'red' ? 'red' : 'yellow');
  const statsPatch = {stats:{[type==='red'?'redCards':'yellowCards']:{[s]:Number(state.stats?.[type==='red'?'redCards':'yellowCards']?.[s]||0)+1}}};
  if(type==='red' || secondYellow){
    statsPatch.redCards = { ...(state.redCards||{home:0,away:0}), [s]: Math.max(0, Number(state.redCards?.[s]||0) + 1) };
  }
  sync.update(statsPatch);
  logMatchEvent(logType, s, player, why, snapshot);
}
function triggerSub(side,change={out:{num:'',name:'Tired legs'},in:{num:'',name:'Fresh legs'}}, autoSwap=state.autoUpdateLineup!==false){
  triggerSubs(side,[change],autoSwap);
}
function triggerSubs(side,changes, autoSwap=state.autoUpdateLineup!==false){
  const s = side === 'away' ? 'away' : 'home';
  const minute=minuteNow();
  const snapshot = captureEventSnapshot('sub', s);
  const clean=(changes||[]).slice(0,3).map(ch=>({
    out:{num:ch.out?.num??ch.out?.number??'', name:ch.out?.name??String(ch.out??'') , pos:ch.out?.pos||''},
    in:{num:ch.in?.num??ch.in?.number??'', name:ch.in?.name??String(ch.in??''), pos:ch.in?.pos||''}
  }));
  const roster = autoSwap ? substitutionPatch(side,clean) : {};
  const evLabels = currentEventLabels();
  const payload={type:'substitution',overlay:'substitution',side:s,ins:clean.map(c=>c.in),outs:clean.map(c=>c.out),changes:clean,minute,label:evLabels.substitution,eventLabels:evLabels,duration:autoHideDurationMs('sub'),...roster};
  sync.trigger(payload);
  activateCardProgress('sub');
  const detail = clean.map(c=>`${c.out?.name||'Out'} → ${c.in?.name||'In'}`).join(', ');
  logMatchEvent('sub', s, clean[0]?.in, detail || `${clean.length} change(s)`, snapshot);
}
function triggerOffside(side){
  const evLabels = currentEventLabels();
  const s = side === 'away' ? 'away' : 'home';
  const snapshot = captureEventSnapshot('offside', s);
  sync.trigger({type:'offside',overlay:'offside',side:s,duration:5000,label:evLabels.offside,eventLabels:evLabels});
  logMatchEvent('offside', s, null, `${evLabels.offside} flag`, snapshot);
}
function triggerVar(){ sync.trigger({type:'var',overlay:'var',text:'CHECK IN PROGRESS'}); }
function triggerLowerThird(){ sync.trigger({type:'lowerThird',overlay:'lowerThird',tag:'MATCHDAY',title:'Live from the touchline',sub:'PitchCast Pro broadcast',duration:autoHideDurationMs('lowerThird')}); activateCardProgress('lowerThird'); }
function bcVal(id){ return $(`#${id}`)?.value?.trim() || ''; }
function standingsRows(){
  const rows = Array.isArray(state.standings?.rows) ? state.standings.rows : [];
  if(!rows.length) return [
    {team:'Metro Rovers',p:'0',gd:'0',pts:'0'},
    {team:'Harbor United',p:'0',gd:'0',pts:'0'},
  ];
  return rows;
}
function renderStandingsEditor(){
  const box=$('#standings-editor'); if(!box) return;
  const rows=standingsRows();
  if(box.dataset.count === String(rows.length) && box.querySelector('input')){
    rows.forEach((r,i)=>{
      for(const key of ['team','p','gd','pts']){
        const el=box.querySelector(`[data-standings-row="${i}"][data-standings-key="${key}"]`);
        if(el && document.activeElement!==el) el.value = String(r[key]??'');
      }
    });
    syncWrapUpStandingsDefault();
    return;
  }
  box.innerHTML=rows.map((r,i)=>{
    const detail=[r.w??'',r.d??'',r.l??'',r.gf??'',r.ga??''].some(v=>v!=='')?` · W${r.w??0} D${r.d??0} L${r.l??0} · GF${r.gf??0} GA${r.ga??0}`:'';
    return `<div class="standings-editor-row" title="${esc(String(r.team||'')+detail)}">
    <input data-standings-row="${i}" data-standings-key="team" value="${esc(r.team)}" placeholder="Club">
    <input data-standings-row="${i}" data-standings-key="p" value="${esc(r.p)}" placeholder="P">
    <input data-standings-row="${i}" data-standings-key="gd" value="${esc(r.gd)}" placeholder="GD">
    <input data-standings-row="${i}" data-standings-key="pts" value="${esc(r.pts)}" placeholder="PTS">
    <button class="remove" data-standings-remove="${i}" title="Remove row">×</button>
  </div>`;
  }).join('');
  box.dataset.count=String(rows.length);
  syncWrapUpStandingsDefault();
}
const LAST_APPLIED_STANDINGS_KEY = 'pc_lastAppliedStandingsMatchId';
function commitStandings(rows, extraPatch){
  const clean=rows.slice(0,20).map(r=>{
    const out={team:String(r.team||''),p:String(r.p??''),gd:String(r.gd??''),pts:String(r.pts??'')};
    ['w','d','l','gf','ga'].forEach(k=>{ if(r[k]!==undefined && r[k]!==null && r[k]!=='') out[k]=String(r[k]); });
    return out;
  });
  const patch=isObj(extraPatch)?extraPatch:{};
  sync.update({...patch, standings:{rows:clean}});
  const appliedId=patch.lastAppliedStandingsMatchId!==undefined?patch.lastAppliedStandingsMatchId:(state.lastAppliedStandingsMatchId||'');
  try{ syncActiveTournamentSnapshot({ standings:{rows:clean}, lastAppliedStandingsMatchId:String(appliedId||'') }); }catch{}
  try{ syncPresetsToServer({standings:{rows:clean}, lastAppliedStandingsMatchId:String(appliedId||'')}); }catch{}
}
function normStandingsTeam(s){
  return String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
}
function standingsMatchKey(names, hs, as){
  const h=normStandingsTeam(names?.home);
  const a=normStandingsTeam(names?.away);
  return [h,a,Math.max(0,Math.floor(Number(hs)||0)),Math.max(0,Math.floor(Number(as)||0))].join('|');
}
function standingsOutcomePts(gf,ga){
  if(gf>ga) return {w:1,d:0,l:0,pts:3};
  if(gf===ga) return {w:0,d:1,l:0,pts:1};
  return {w:0,d:0,l:1,pts:0};
}
function findStandingsRow(rows, name, abbrName){
  const key=normStandingsTeam(name);
  const abbrKey=normStandingsTeam(abbrName);
  return rows.find(r=>normStandingsTeam(r.team)===key)
    || (abbrKey ? rows.find(r=>normStandingsTeam(r.team)===abbrKey) : null)
    || null;
}
function ensureStandingsRow(rows, name){
  const row={team:String(name||'Team'),p:'0',gd:'0',pts:'0',w:'0',d:'0',l:'0',gf:'0',ga:'0'};
  rows.push(row);
  return row;
}
function sortStandingsRows(rows){
  rows.sort((x,y)=>(Number(y.pts)||0)-(Number(x.pts)||0)
    || (Number(y.gd)||0)-(Number(x.gd)||0)
    || (Number(y.gf)||0)-(Number(x.gf)||0)
    || String(x.team||'').localeCompare(String(y.team||''), undefined, {sensitivity:'base'}));
  return rows;
}
function syncWrapUpStandingsDefault(){
  const cb=$('#wrap-up-auto-standings'); if(!cb || cb.dataset.userSet==='1') return;
  const names=reportTeamNames();
  const rows=standingsRows();
  const h=findStandingsRow(rows,names.home,abbrev('home'));
  const a=findStandingsRow(rows,names.away,abbrev('away'));
  cb.checked=!!(h && a);
}
function applyResultToStandings(opts={}){
  if(!opts || typeof opts!=='object') opts={};
  const names=reportTeamNames();
  const hs=Math.max(0,Math.floor(Number(state.scores?.home)||0));
  const as=Math.max(0,Math.floor(Number(state.scores?.away)||0));
  const matchKey=standingsMatchKey(names,hs,as);
  const force=opts.force===true;
  let storedLast=state.lastAppliedStandingsMatchId||'';
  try{ if(!storedLast) storedLast=localStorage.getItem(LAST_APPLIED_STANDINGS_KEY)||''; }catch{}
  if(!force && storedLast && storedLast===matchKey){
    const msg=`Standings already updated for ${names.home} ${hs}-${as} ${names.away}. Reset for a new match before applying again.`;
    const status=$('#standings-apply-status'); if(status) status.textContent=msg;
    toast(msg);
    return {applied:false, reason:'duplicate', matchKey};
  }

  const rows=standingsRows().map(r=>({...r}));
  const hRowExisting=findStandingsRow(rows,names.home,abbrev('home'));
  const aRowExisting=findStandingsRow(rows,names.away,abbrev('away'));
  const hRow=hRowExisting || ensureStandingsRow(rows,names.home);
  let aRow=aRowExisting || ensureStandingsRow(rows,names.away);
  if(aRow===hRow) aRow=ensureStandingsRow(rows,names.away);

  const updateRow=(r,gf,ga)=>{
    const p0=Math.max(0,Math.floor(Number(r.p)||0));
    let w0=Number(r.w), d0=Number(r.d), l0=Number(r.l), gf0=Number(r.gf), ga0=Number(r.ga);
    if([w0,d0,l0,gf0,ga0].some(n=>!Number.isFinite(n)||n<0)){
      const pts0=Math.max(0,Math.floor(Number(r.pts)||0));
      const gd0=Math.floor(Number(r.gd)||0);
      const wins=Math.min(p0,Math.floor(pts0/3));
      const draws=Math.min(p0-wins,Math.max(0,pts0-wins*3));
      w0=wins; d0=draws; l0=Math.max(0,p0-wins-draws);
      gf0=Math.max(0,gd0); ga0=Math.max(0,-gd0);
    }
    const outcome=standingsOutcomePts(gf,ga);
    const pts0=Math.max(0,Math.floor(Number(r.pts)||0));
    r.p=String(p0+1);
    r.w=String(w0+outcome.w);
    r.d=String(d0+outcome.d);
    r.l=String(l0+outcome.l);
    r.gf=String(gf0+gf);
    r.ga=String(ga0+ga);
    const gd=(gf0+gf)-(ga0+ga);
    r.gd=gd>0?`+${gd}`:String(gd);
    r.pts=String(pts0+outcome.pts);
  };
  updateRow(hRow,hs,as);
  updateRow(aRow,as,hs);
  sortStandingsRows(rows);
  try{ localStorage.setItem(LAST_APPLIED_STANDINGS_KEY, matchKey); }catch{}
  commitStandings(rows, {lastAppliedStandingsMatchId:matchKey});

  const hDelta=standingsOutcomePts(hs,as).pts;
  const aDelta=standingsOutcomePts(as,hs).pts;
  const added=[];
  if(!hRowExisting) added.push(names.home);
  if(!aRowExisting) added.push(names.away);
  const addedNote=added.length?` Added to table: ${added.join(', ')}.`:'';
  const summary=`Standings updated: ${names.home} +${hDelta} pts, ${names.away} +${aDelta} pts.${addedNote}`;
  const status=$('#standings-apply-status'); if(status) status.textContent=summary;
  if(!opts.silent) toast(summary);
  return {applied:true, matchKey, homePts:hDelta, awayPts:aDelta, added};
}
function bcLines(id){
  const raw=bcVal(id);
  if(raw) return raw.split('\n').map(s=>s.trim()).filter(Boolean);
  // Phone/OBS quick triggers have no editable fields, so use sensible defaults.
  if(id==='bc-fixtures') return ['Home vs Away | Sat 20:00'];
  if(id==='bc-standings') return ['Home FC | 5 | +7 | 13','Away FC | 5 | +4 | 10'];
  return [];
}
function toggleChannelBug(){
  const on=state.activeOverlayTriggers?.channelBug!==false;
  sync.update({activeOverlayTriggers:{channelBug:!on}});
}
function triggerBroadcastOverlay(kind){
  if(kind==='standings'){
    const rows=standingsRows();
    sync.trigger({type:'standings',overlay:'standings',rows,duration:7000});
    return;
  }
  const side=bcVal('bc-side')==='away'?'away':'home';
  if(kind==='double-yellow'){ openRosterEventModal('card',side,'yellow','2nd Yellow'); return; }
  if(kind==='offside'){ triggerOffside(side); return; }
  if(kind==='replay'){ sync.trigger({type:'replay',overlay:'replay',label:bcVal('bc-replay-label')||'REPLAY',duration:autoHideDurationMs('wipe')}); activateCardProgress('wipe'); return; }
  if(kind==='live-wipe'){
    sync.trigger({type:'liveWipe',overlay:'liveWipe',label:'LIVE',sub:bcVal('bc-live-sub')||'ON AIR NOW',duration:1800});
    return;
  }
  if(kind==='highlight-wipe'){
    sync.trigger({type:'highlightWipe',overlay:'highlightWipe',label:bcVal('bc-highlight-label')||'HIGHLIGHTS',sub:`${state.teamNames?.home||'HOME'} vs ${state.teamNames?.away||'AWAY'}`,duration:1800});
    return;
  }
  if(kind==='penalties'){ showPenaltyBoard(); return; }
  if(kind==='matchday'){
    const evLabels = currentEventLabels();
    const activeCompetition = state.eventAssets?.competitionName
      || ({ pl:'PREMIER LEAGUE', laliga:'LALIGA EA SPORTS', ucl:'CHAMPIONS LEAGUE', custom:'LIVE BROADCAST' }[String(state.activeTheme||'pl')])
      || 'LIVE MATCH';
    sync.trigger({type:'matchday',overlay:'matchday',sub:bcVal('bc-competition')||activeCompetition,venue:bcVal('bc-venue')||'STADIUM',kickoff:bcVal('bc-kickoff'),label:evLabels.kickoff,halfTimeLabel:evLabels.halfTime,fullTimeLabel:evLabels.fullTime,eventLabels:evLabels,duration:8000});
    return;
  }
  if(kind==='referee'){
    const extra=bcVal('bc-officials').split(',').map(s=>s.trim()).filter(Boolean);
    sync.trigger({type:'referee',overlay:'referee',name:bcVal('bc-referee')||'TBD',asst1:extra[0]||'',asst2:extra[1]||'',var:extra[2]||'',duration:7000});
    return;
  }
  if(kind==='fixtures'){
    const list=bcLines('bc-fixtures').map(line=>{
      const [match,date='']=line.split('|').map(s=>s.trim());
      return {match,date};
    }).slice(0,5);
    sync.trigger({type:'fixtures',overlay:'fixtures',list,duration:7000});
    return;
  }
  if(kind==='form'){
    const forms=(id,fallback)=>{
      const raw=bcVal(id).toUpperCase().replace(/[^WDL]/g,'').slice(0,5);
      return (raw||fallback).split('');
    };
    sync.trigger({type:'form',overlay:'form',home:forms('bc-form-home','WWDWL'),away:forms('bc-form-away','WDWWW'),duration:7000});
    return;
  }
}
let clearWipeTimer = null;
function wipeAndClearOverlays() {
  cancelFullTimeWrapTimer();
  clearTimeout(clearWipeTimer);
  clearTimeout(lineupHideTimer);
  lineupHideTimer = null;
  clearSpotlightTimersFor();
  stopLineupShowcase();
  // clear event card progress bars
  ['goal','card','sub','lowerThird','wipe'].forEach(deactivateCardProgress);
  const name = String(state.channelName || 'LIVE').toUpperCase();
  sync.trigger({ type: 'replay', overlay: 'replay', label: name, duration: 1100 });
  clearWipeTimer = setTimeout(() => {
    sync.update({
      activeOverlay: null,
      activeOverlayTriggers: {
        goal: null, card: null, substitution: null, lowerThird: null, var: null,
        offside: null, liveWipe: null, highlightWipe: null, gridGraphic: null,
        penalties: null, matchday: null, referee: null, fixtures: null,
        form: null, standings: null, showPoints: null, upNext: null, lineup: false, lineupShowcase: null,
        stats: false, ...spotlightNullMap(), scoreboard: state.activeOverlayTriggers?.scoreboard !== false,
      },
      activeOverlays: {
        scoreboard: state.activeOverlayTriggers?.scoreboard !== false,
        lineup: null, stats: false, lowerThird: null, var: null,
        eventBanner: null, ticker: false, liveWipe: null, highlightWipe: null,
        gridGraphic: null, penalties: null, offside: null, replay: null, lineupShowcase: null,
      },
      ticker: { ...(state.ticker || {}), visible: false },
      activeStudioScene: null,
    });
    const grid=$('#layer-grid'); if(grid) grid.innerHTML='';
    setTimeout(() => sync.update({ activeOverlayTriggers: { replay: null }, activeOverlays: { replay: null } }), 700);
  }, 420);
}
function clearOverlays(){
  clearTimeout(lineupHideTimer); lineupHideTimer=null;
  clearSpotlightTimersFor();
  stopLineupShowcase();
  ['goal','card','sub','lowerThird','wipe'].forEach(deactivateCardProgress);
  sync.update({
    activeOverlay:null,
    activeOverlayTriggers:{
      goal:null,card:null,substitution:null,lowerThird:null,var:null,
      offside:null,replay:null,liveWipe:null,highlightWipe:null,
      gridGraphic:null,penalties:null,matchday:null,referee:null,
      fixtures:null,form:null,standings:null,lineup:false,
      lineupShowcase:null,stats:false,...spotlightNullMap(),
      scoreboard:state.activeOverlayTriggers?.scoreboard!==false,
    },
    activeOverlays:{
      scoreboard:state.activeOverlayTriggers?.scoreboard!==false,
      lineup:null,stats:false,lowerThird:null,var:null,eventBanner:null,ticker:false,
      offside:null,replay:null,liveWipe:null,highlightWipe:null,gridGraphic:null,penalties:null,
      lineupShowcase:null
    },
    activeStudioScene:null,
    ticker:{...(state.ticker||{}),visible:false},
    lineupView: state.lineupView || 'home'
  });
  const grid=$('#layer-grid'); if(grid) grid.innerHTML='';
}
/* ============================================================
   PREVIEW → TAKE (optional two-step event trigger)
   ============================================================ */
const PREVIEW_TAKE_LS_KEY = 'pitchcast-preview-take';
const PREVIEW_TAKE_EVENT_NAMES = new Set(['goal-home','yellow-home','red-home','sub-home','lower-third','replay']);
let previewTakeEnabled = false;
let stagedGraphic = null; // { name, label }

function loadPreviewTakePref() {
  try { previewTakeEnabled = localStorage.getItem(PREVIEW_TAKE_LS_KEY) === '1'; } catch { previewTakeEnabled = false; }
}
function savePreviewTakePref() {
  try { localStorage.setItem(PREVIEW_TAKE_LS_KEY, previewTakeEnabled ? '1' : '0'); } catch {}
}
function stagedLabelFor(name) {
  const map = {
    'goal-home': 'Goal',
    'yellow-home': 'Yellow card',
    'red-home': 'Red card',
    'sub-home': 'Substitution',
    'lower-third': 'Lower third',
    'replay': 'Replay wipe',
  };
  if (map[name]) return map[name];
  const btn = document.querySelector(`[data-event="${CSS.escape(String(name))}"]`);
  const strong = btn?.querySelector('strong');
  return strong?.textContent?.trim() || String(name || 'Graphic');
}
function renderStagedGraphic() {
  const bar = $('#staged-graphic-bar');
  const label = $('#staged-graphic-label');
  const toggle = $('#preview-take-toggle');
  if (toggle) toggle.checked = !!previewTakeEnabled;
  if (!bar) return;
  const show = !!(previewTakeEnabled && stagedGraphic);
  bar.style.display = show ? 'flex' : 'none';
  if (label) label.textContent = stagedGraphic?.label || '—';
}
function setPreviewTakeEnabled(on) {
  previewTakeEnabled = !!on;
  savePreviewTakePref();
  if (!previewTakeEnabled) stagedGraphic = null;
  renderStagedGraphic();
  toast(previewTakeEnabled ? 'Preview → Take enabled: event cards will stage before going live.' : 'Preview → Take disabled.');
}
function stageGraphic(name) {
  stagedGraphic = { name: String(name), label: stagedLabelFor(name) };
  renderStagedGraphic();
  toast(`Staged: ${stagedGraphic.label}. Press Enter to take or Escape to discard.`);
}
function discardStagedGraphic(opts = {}) {
  if (!stagedGraphic) { renderStagedGraphic(); return; }
  const was = stagedGraphic.label;
  stagedGraphic = null;
  renderStagedGraphic();
  if (!opts.silent) toast(`Discarded staged graphic: ${was}`);
}
function takeStagedGraphic() {
  if (!stagedGraphic) return false;
  const next = stagedGraphic;
  stagedGraphic = null;
  renderStagedGraphic();
  executeEventName(next.name);
  return true;
}

function executeEventName(name){
  if(['double-yellow-home','double-yellow-away','offside-home','offside-away'].includes(name)){
    const side = name.endsWith('away') ? 'away' : 'home';
    if(name.startsWith('double-yellow')) openRosterEventModal('card', side, 'yellow', '2nd Yellow');
    else triggerOffside(side);
    return;
  }
  if(['double-yellow','offside','replay','live-wipe','highlight-wipe','penalties','matchday','referee','fixtures','form','standings','channelbug','channel-bug'].includes(name)){
    if(name==='channelbug'||name==='channel-bug') toggleChannelBug();
    else triggerBroadcastOverlay(name);
    return;
  }
  const [kind,side]=name.split('-');
  if(kind==='goal') openRosterEventModal('goal',side);
  else if(kind==='yellow') openRosterEventModal('card',side,'yellow');
  else if(kind==='red') openRosterEventModal('card',side,'red');
  else if(kind==='sub') openRosterEventModal('sub',side);
  else if(kind==='var') triggerVar();
  else if(kind==='lower') triggerLowerThird();
}

function handleEventName(name){
  if (previewTakeEnabled && PREVIEW_TAKE_EVENT_NAMES.has(String(name))) {
    stageGraphic(name);
    return;
  }
  executeEventName(name);
}

/* ============================================================
   EXTRA TIME / PENALTIES + VISUAL CMS / GRID BUILDER
   ============================================================ */
function setMatchPhase(phase){
  const next=['ET1','ET2','PENS','FT'].includes(phase)?phase:'FT';
  const patch={period:next,clockSeconds:0,clockSec:0,clockBaseSec:0,clockBaseSeconds:0,clockStartedAt:null,clockRunning:false};
  if(next==='PENS'){ patch.penalties={...freshPenalties(),visible:true}; patch.activeOverlayTriggers={penalties:null}; }
  sync.update(patch);
}
function freshPenalties(){
  return {visible:false,home:[],away:[],turn:'home'};
}
// Legacy helper kept for callers that still ask for phase/winner from kick arrays.
function penaltyOutcome(homeKicks,awayKicks){
  const st=computePenaltyStatus({home:homeKicks,away:awayKicks});
  return {phase:st.winner?'complete':(st.isSudden?'suddenDeath':'bestOf5'),winner:st.winner};
}
function normalizePenalties(p={}){ return PC.normalizePenalties(p||{}); }
function penaltiesState(){ return normalizePenalties(state.penalties||{}); }
let penStatusNote = '';
function setPenStatus(msg){ penStatusNote = String(msg||''); $$('#pen-status,[data-pen-status]').forEach(el=>{ if(el.textContent!==penStatusNote) el.textContent=penStatusNote; }); }
// Compatibility patch writer: legacy homeKicks/awayKicks inputs map onto the array board.
function updatePenalties(patch){
  const cur=penaltiesState();
  const next={...cur};
  if(Array.isArray(patch.home)) next.home=[...patch.home];
  else if(Array.isArray(patch.homeKicks)) next.home=[...patch.homeKicks];
  if(Array.isArray(patch.away)) next.away=[...patch.away];
  else if(Array.isArray(patch.awayKicks)) next.away=[...patch.awayKicks];
  if(patch.turn) next.turn=patch.turn==='away'?'away':'home';
  if(patch.visible!==undefined) next.visible=!!patch.visible;
  if(patch.round!==undefined) next.round=Math.max(1,Math.floor(Number(patch.round)||1));
  const normalized=normalizePenalties(next);
  const payload={penalties:normalized};
  if(state.activeOverlayTriggers?.penalties){
    payload.activeOverlayTriggers={penalties:{...state.activeOverlayTriggers.penalties,active:true}};
  }
  sync.update(payload);
}
// Director/Phone step buttons keep their existing data-pen-step values.
function penaltyStep(which){
  const v=String(which||'');
  if(v==='reset'){
    if(!confirm('Reset the penalty shootout? All kicks will be cleared.')) return;
    resetPenalties(); setPenStatus('Shootout reset — home to kick first.'); return;
  }
  if(v==='undo'){
    if(undoLastPenalty()) setPenStatus('Last shot undone.');
    else setPenStatus('Nothing to undo — no shots recorded.');
    return;
  }
  const side=v.startsWith('home')?'home':(v.startsWith('away')?'away':'');
  if(!side) return;
  const cur=computePenaltyStatus(penaltiesState());
  if(cur.winner){ setPenStatus('Shootout complete — reset to start again.'); return; }
  const ok = recordPenalty(side, v.includes('miss') ? 'miss' : 'goal');
  const pen=penaltiesState();
  const next=computePenaltyStatus(pen);
  if(!ok){ setPenStatus('Shot not recorded.'); return; }
  if(next.winner) setPenStatus(`${abbrev(next.winner)} wins the shootout ${next.hScore}–${next.aScore}.`);
  else if(next.isSudden) setPenStatus(`Sudden death · round ${next.round} — ${abbrev(pen.turn)} to kick.`);
  else setPenStatus(`Best of 5 · round ${next.round} — ${abbrev(pen.turn)} to kick.`);
}
function showPenaltyBoard(){
  sync.update({
    penalties:{...(state.penalties||{home:[],away:[],turn:'home'}),visible:true},
    activeOverlayTriggers:{penalties:{active:true}},
  });
}
function togglePenaltyBoard(){
  const pen=penaltiesState();
  const visible=!(pen.visible||state.activeOverlayTriggers?.penalties);
  sync.update({
    penalties:{...pen,visible},
    activeOverlayTriggers:{...(state.activeOverlayTriggers||{}),penalties:visible?{active:true}:null},
  });
}

/* ============================================================
   QUICK ROSTER EVENT MODALS
   ============================================================ */
let rosterPicker=null;
function rosterTile(p,i,selected,prefix){
  const num=jerseyNum(p,i+1);
  const name=p.name||'Player';
  return `<button class="roster-tile${selected?' selected':''}" data-roster="${prefix}-${i}" aria-pressed="${selected}"><b>#${esc(num)}${p.pos?' · '+esc(p.pos):''}</b><span>${esc(name)}</span></button>`;
}
function openRosterEventModal(kind,side,type='yellow',presetReason=''){
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  const isSub=kind==='sub', isCard=kind==='card';
  const heading=kind==='goal'?'Goal scorer':isSub?'Substitution':isCard?'Card recipient':'Player';
  let activeSide = side === 'away' ? 'away' : 'home';
  let cardType = type || 'yellow';
  let reasonVal = presetReason || '';
  let assistVal = '';
  let customVal = '';
  let customNumVal = '';
  let autoSwapVal = state.autoUpdateLineup !== false;
  const sel=new Map();
  const subPairs=[];
  const close=()=>{overlay.remove();rosterPicker=null;};

  const render=()=>{
    const teamLabel = state.teamNames?.[activeSide] || abbrev(activeSide);
    const rosterColumns=`<div class="roster-cols">
      <div><h4>Starting XI</h4><div class="roster-grid">${roster(activeSide).map((p,i)=>rosterTile(p,i,sel.has(`xi-${i}`),`xi-${i}`)).join('') || '<div class="tiny muted">No XI players yet.</div>'}</div></div>
      <div><h4>Bench</h4><div class="roster-grid">${benchRoster(activeSide).map((p,i)=>rosterTile(p,i,sel.has(`bench-${i}`),`bench-${i}`)).join('') || '<div class="tiny muted">No bench players yet.</div>'}</div></div>
    </div>`;
    let extra='';
    if(isCard) extra=`<div class="field"><label>Card</label><select id="roster-card-type"><option value="yellow"${cardType==='yellow'?' selected':''}>Yellow</option><option value="red"${cardType==='red'?' selected':''}>Red</option></select></div>
      <div class="field"><label>Reason</label><select id="roster-card-reason"><option${reasonVal==='Foul'?' selected':''}>Foul</option><option${reasonVal==='Dissent'?' selected':''}>Dissent</option><option${reasonVal==='2nd Yellow'?' selected':''}>2nd Yellow</option><option${reasonVal==='Handball'?' selected':''}>Handball</option><option${reasonVal==='Offside'?' selected':''}>Offside</option></select></div>`;
    else if(isSub) extra=`<div class="row" style="margin-top:10px;align-items:center;justify-content:space-between"><label class="check"><input type="checkbox" id="roster-auto-swap"${autoSwapVal?' checked':''}> Auto-swap XI &amp; Bench</label><button class="btn sm" id="roster-add-sub">+ Add another sub</button></div><div id="roster-sub-rows" class="tiny muted" style="margin-top:8px"></div>`;
    else extra=`<div class="field"><label>Assist (optional)</label><input id="roster-assist" placeholder="Player name" value="${esc(assistVal)}"></div>`;

    overlay.innerHTML=`<div class="modal roster-modal">
      <div class="modal-head">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <h2 style="margin:0">${esc(heading)} · ${esc(teamLabel)}</h2>
          <div style="display:inline-flex;gap:4px;padding:3px;border:1px solid var(--line);border-radius:999px;background:rgba(0,0,0,.2)">
            <button type="button" class="btn sm${activeSide==='home'?' primary':''}" data-roster-side="home" style="min-width:64px;padding:4px 10px">Home</button>
            <button type="button" class="btn sm${activeSide==='away'?' primary':''}" data-roster-side="away" style="min-width:64px;padding:4px 10px">Away</button>
          </div>
        </div>
        <button class="btn icon" id="roster-close">×</button>
      </div>
      <div class="roster-note">${isSub?'Build 1–3 substitution pairs. Pick an OUT player (XI) then an IN player (Bench), then add the row.':'Tap a player from the XI or bench. A custom name takes priority over the grid.'}</div>
      ${rosterColumns}
      <div class="roster-custom"><input id="roster-custom" placeholder="Or type a custom player name" value="${esc(customVal)}"><input id="roster-custom-num" type="text" inputmode="numeric" placeholder="#" maxlength="3" value="${esc(customNumVal)}"></div>
      ${extra?`<div style="margin-top:12px">${extra}</div>`:''}
      <div class="roster-actions"><span class="tiny muted" id="roster-status">${isSub?'Select an OUT (XI) and IN (Bench).':'Tap one player to continue.'}</span><button class="btn primary" id="roster-confirm" disabled>${isSub?'Push Sub Card':'Trigger graphic'}</button></div>
    </div>`;

    bind();
  };

  const bind=()=>{
    // Home/Away toggle (re-renders XI/Bench for chosen team without closing)
    overlay.querySelectorAll('[data-roster-side]').forEach(btn=>{
      btn.onclick=()=>{
        const next = btn.dataset.rosterSide === 'away' ? 'away' : 'home';
        if(next === activeSide) return;
        const custom=$('#roster-custom',overlay); if(custom) customVal=custom.value;
        const num=$('#roster-custom-num',overlay); if(num) customNumVal=num.value;
        const assist=$('#roster-assist',overlay); if(assist) assistVal=assist.value;
        const ctype=$('#roster-card-type',overlay); if(ctype) cardType=ctype.value;
        const reason=$('#roster-card-reason',overlay); if(reason) reasonVal=reason.value;
        const as=$('#roster-auto-swap',overlay); if(as) autoSwapVal=as.checked;
        activeSide = next;
        sel.clear(); // selections belong to the chosen team
        render();
      };
    });

    const tiles=$$('[data-roster]',overlay);
    const custom=$('#roster-custom',overlay);
    const resolve=(key)=>{
      const [group,idx]=key.split('-');
      const list=group==='xi'?roster(activeSide):benchRoster(activeSide);
      return list[Number(idx)];
    };
    const renderSubRows=()=>{
      const host=$('#roster-sub-rows',overlay); if(!host) return;
      host.innerHTML = subPairs.length ? subPairs.map((p,i)=>`<div style="display:flex;gap:8px;align-items:center;margin:4px 0"><span class="pill">OUT</span> ${esc(p.out.num?('#'+p.out.num+' '):'')}${esc(p.out.name)} <span class="pill">IN</span> ${esc(p.in.num?('#'+p.in.num+' '):'')}${esc(p.in.name)} <button class="btn sm bad" data-rm-sub="${i}" style="margin-left:auto">×</button></div>`).join('') : '<span class="muted">No substitution rows added yet.</span>';
      host.querySelectorAll('[data-rm-sub]').forEach(b=>b.onclick=()=>{ subPairs.splice(Number(b.dataset.rmSub),1); renderSubRows(); refresh(); });
    };
    const refresh=()=>{
      tiles.forEach(t=>t.classList.toggle('selected', sel.has(t.dataset.roster)));
      const confirm=$('#roster-confirm',overlay);
      const hasCustom=!!(custom && custom.value.trim());
      if(isSub){
        const outKey=[...sel.keys()].find(k=>k.startsWith('xi-'));
        const inKey=[...sel.keys()].find(k=>k.startsWith('bench-'));
        const readyPair = !!(outKey && (inKey || hasCustom));
        confirm.disabled = !(subPairs.length>0 || readyPair);
        $('#roster-status',overlay).textContent = subPairs.length?`${subPairs.length} sub row(s) ready. Add another or apply.`:(readyPair?'Pair selected. Add row or apply.':'Select an OUT (XI) and IN (Bench).');
        const addBtn=$('#roster-add-sub',overlay); if(addBtn) addBtn.disabled = !(readyPair && subPairs.length < 3);
      } else {
        const ready=hasCustom||sel.size>=1;
        confirm.disabled=!ready;
        $('#roster-status',overlay).textContent = hasCustom?'Custom player ready':(sel.size?'Player selected':'Tap one player to continue.');
      }
    };

    tiles.forEach(t=>t.onclick=()=>{
      const key=t.dataset.roster;
      if(sel.has(key)) { sel.delete(key); refresh(); return; }
      if(isSub){
        const group=key.split('-')[0];
        for(const k of [...sel.keys()]) if(k.startsWith(group+'-')) sel.delete(k);
        sel.set(key, resolve(key));
        if(custom) custom.value=''; customVal=''; const n=$('#roster-custom-num',overlay); if(n) n.value=''; customNumVal='';
      } else {
        sel.clear(); sel.set(key,resolve(key));
        if(custom) custom.value=''; customVal=''; const n=$('#roster-custom-num',overlay); if(n) n.value=''; customNumVal='';
      }
      refresh();
    });

    if(custom) custom.addEventListener('input',()=>{ customVal=custom.value; refresh(); });
    const numInput=$('#roster-custom-num',overlay); if(numInput) numInput.addEventListener('input',()=>{ customNumVal=numInput.value; });
    const assistEl=$('#roster-assist',overlay); if(assistEl) assistEl.addEventListener('input',()=>{ assistVal=assistEl.value; });
    const typeEl=$('#roster-card-type',overlay); if(typeEl) typeEl.addEventListener('change',()=>{ cardType=typeEl.value; });
    const reasonEl2=$('#roster-card-reason',overlay); if(reasonEl2) reasonEl2.addEventListener('change',()=>{ reasonVal=reasonEl2.value; });
    const autoSwapEl=$('#roster-auto-swap',overlay); if(autoSwapEl) autoSwapEl.addEventListener('change',()=>{ autoSwapVal=autoSwapEl.checked; });

    rosterPicker={overlay,close};
    $('#roster-close',overlay).onclick=close;
    overlay.onclick=(e)=>{if(e.target===overlay) close();};

    if(isSub){
      renderSubRows();
      const addBtn=$('#roster-add-sub',overlay);
      if(addBtn) addBtn.onclick=()=>{
        const outKey=[...sel.keys()].find(k=>k.startsWith('xi-'));
        const inKey=[...sel.keys()].find(k=>k.startsWith('bench-'));
        const cEl=$('#roster-custom',overlay); const nEl=$('#roster-custom-num',overlay);
        if(!outKey || (!inKey && !(cEl && cEl.value.trim())) || subPairs.length>=3) return;
        const ref=(p)=>({num:jerseyNum(p),name:p.name,pos:p.pos||p.position});
        const outP=resolve(outKey);
        let inP = inKey ? resolve(inKey) : null;
        if(!inP && cEl?.value.trim()) inP={num:nEl?.value||'',name:cEl.value.trim()};
        if(outP && inP){
          subPairs.push({out:ref(outP), in:ref(inP)});
          sel.clear(); if(cEl) cEl.value=''; if(nEl) nEl.value=''; customVal=''; customNumVal='';
          renderSubRows(); refresh();
        }
      };
    }

    $('#roster-confirm',overlay).onclick=()=>{
      const customEl=$('#roster-custom',overlay);
      const numEl=$('#roster-custom-num',overlay);
      const customName=(customEl?.value||'').trim();
      const numInput=(numEl?.value||'').trim();
      const ref=(p)=>({num:jerseyNum(p),name:p?.name||'',pos:p?.pos||p?.position||''});
      const customRef=()=>({num:numInput,name:customName});
      if(isSub){
        const autoSwap = $('#roster-auto-swap',overlay)?.checked !== false;
        const changes=[...subPairs];
        const outKey=[...sel.keys()].find(k=>k.startsWith('xi-'));
        const inKey=[...sel.keys()].find(k=>k.startsWith('bench-'));
        if(outKey && inKey) changes.push({out:ref(resolve(outKey)), in:ref(resolve(inKey))});
        else if(outKey && customName) changes.push({out:ref(resolve(outKey)), in:customRef()});
        if(!changes.length) return;
        triggerSubs(activeSide, changes.slice(0,3), autoSwap);
      } else {
        const picked=[...sel.values()];
        const player=customName?customRef():(picked[0]?ref(picked[0]):null);
        if(!player || !player.name) return;
        if(isCard) triggerCard(activeSide,$('#roster-card-type',overlay)?.value||cardType,player,$('#roster-card-reason',overlay)?.value||reasonVal||'');
        else triggerGoal(activeSide,player,$('#roster-assist',overlay)?.value.trim()||'');
      }
      close();
    };

    refresh();
  };

  render();
  document.body.appendChild(overlay);
}
function closeRosterEventModal(){ if(rosterPicker) rosterPicker.close(); }
let lineupHideTimer=null;
function lineupViewNow(){
  const flag=state.activeOverlayTriggers?.lineup;
  if(isObj(flag)&&['home','away','both','compare'].includes(flag.view)) return flag.view==='compare'?'both':flag.view;
  const ao=state.activeOverlays?.lineup;
  if(ao==='compare') return 'both';
  if(['home','away','both'].includes(ao)) return ao;
  return ['home','away','both'].includes(state.lineupView)?state.lineupView:'home';
}
function hideLineup(force=false){
  const flag=state.activeOverlayTriggers?.lineup;
  stopLineupShowcase();
  if(!flag && !force) {
    // still ensure normalized clear
    sync.update({activeOverlayTriggers:{lineup:false,lineupShowcase:false},activeOverlays:{lineup:null}});
    return;
  }
  if(overlayExiting('lineup') && !force) {
    clearTimeout(lineupHideTimer); lineupHideTimer=null;
    sync.update({activeOverlayTriggers:{lineup:false,lineupShowcase:false},activeOverlays:{lineup:null}});
    return;
  }
  clearTimeout(lineupHideTimer);
  const view=lineupViewNow();
  sync.update({lineupView:view,activeOverlayTriggers:{lineup:{exiting:true,view},lineupShowcase:false},activeOverlays:{lineup:view==='both'?'compare':view}});
  lineupHideTimer=setTimeout(()=>{
    lineupHideTimer=null;
    sync.update({activeOverlayTriggers:{lineup:false,lineupShowcase:false},activeOverlays:{lineup:null}});
  },430);
}
function toggleLineup(){
  const flag=state.activeOverlayTriggers?.lineup;
  if(flag && !overlayExiting('lineup')) hideLineup();
  else if(flag && overlayExiting('lineup')) hideLineup(true);
  else setLineupView(lineupViewNow());
}
// Replace setLineupView(view)
function setLineupView(view) {
  clearTimeout(lineupHideTimer);
  lineupHideTimer = null;
  if (view === 'hide') {
    stopLineupShowcase();
    hideLineup();
    return;
  }
  const lineup = view === 'both' ? 'compare' : view;
  if (state.lineupDisplayMode === 'showcase' && (view === 'home' || view === 'away')) {
    sync.update({
      lineupView: view,
      activeOverlays: { lineup },
      activeOverlayTriggers: { lineup: { active: true, view } },
    });
    startLineupShowcase(view);
  } else {
    stopLineupShowcase();
    sync.update({
      lineupView: view,
      activeOverlays: { lineup },
      activeOverlayTriggers: { lineup: { active: true, view } },
    });
  }
}
function wireLineupViewButtons(){
  $$('[data-lineup-view]').forEach(b=>{
    if(b.dataset.wired) return; b.dataset.wired='1';
    b.onclick=()=>setLineupView(b.dataset.lineupView);
  });
}
document.addEventListener('keydown',e=>{if(e.key==='Escape') closeRosterEventModal();});

/* ============================================================
   PAIRING MODAL
   ============================================================ */
async function openPairModal(){
  let info=null;
  try{
    const r=await fetch('/api/network-info'); if(r.ok) info=await r.json();
  }catch{}
  let url=info?.urls?.mobilePhoneRemote||`http://${location.hostname==='localhost'?'192.168.1.1':location.hostname}:3000/?mode=phone`;
  if(info?.pinEnabled && info?.pin){
    try{
      const parsed=new URL(url, location.href);
      if(!parsed.searchParams.has('pin')) parsed.searchParams.set('pin', info.pin);
      url=parsed.href;
    }catch{}
  }
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal">
    <div class="modal-head"><h2>📱 Instant phone pairing</h2><button class="btn icon" id="pair-close">×</button></div>
    <div class="muted tiny">Scan with the sideline spotter's phone camera, or open the URL directly. Both devices must be on the same Wi‑Fi / hotspot.</div>
    <div class="qr-wrap">${QR.svg(url,{ecc:'M',quiet:4,cell:6})}</div>
    <span class="pair-url mono">${esc(url)}</span>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="pair-copy">Copy URL</button><span class="tiny muted" id="pair-status">${info?'Detected LAN address':'Using fallback address — open on laptop if unreachable'}</span></div>
  </div>`;
  document.body.appendChild(overlay);
  const close=()=>overlay.remove();
  $('#pair-close',overlay).onclick=close;
  overlay.onclick=(e)=>{ if(e.target===overlay) close(); };
  $('#pair-copy',overlay).onclick=async()=>{
    try{ await navigator.clipboard.writeText(url); $('#pair-status',overlay).textContent='Copied!'; }
    catch{ $('#pair-status',overlay).textContent='Select and copy the URL above.'; }
  };
}

/* ============================================================
   RENDER + WIRING
   ============================================================ */
function render(){
  const sig = directorStateSignature();
  if(nonClockSignature !== null && sig === nonClockSignature){
    // Clock-only 1-second tick from the server: update clock text nodes only.
    renderClockOnly();
    return;
  }
  nonClockSignature = sig;
  renderDirector();
}
PC.setRender(render);
PC.setClockHook((sec, text)=>{
  const el = $('#director-preview .mini-clock span:not(.mini-extra)');
  if(el && el.textContent !== text) el.textContent = text;
});

async function launchObsFromUi(){
  const btn = $('#launch-obs-btn');
  const status = $('#server-status-text');
  if(btn) { btn.disabled = true; btn.textContent = 'Launching OBS…'; }
  try{
    let result;
    if(window.pitchcastDesktop?.launchObs){
      result = await window.pitchcastDesktop.launchObs();
    } else {
      const r = await fetch('/api/launch-obs', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
      result = await r.json();
    }
    if(status) status.textContent = result?.ok ? 'OBS launch requested.' : (result?.error || 'Could not launch OBS.');
  }catch(err){
    if(status) status.textContent = 'Could not launch OBS: ' + (err?.message || err);
  }finally{
    if(btn) { btn.disabled = false; btn.textContent = '🚀 Launch OBS Studio'; }
  }
}

async function copyObsUrlFromUi(){
  const url = $('#obs-overlay-url')?.textContent?.trim() || `http://localhost:${location.port||'3000'}/?obs=1`;
  const status = $('#server-status-text');
  try{
    if(window.pitchcastDesktop?.copyText) await window.pitchcastDesktop.copyText(url);
    else if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else {
      const ta=document.createElement('textarea'); ta.value=url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    if(status) status.textContent = 'OBS overlay URL copied.';
  }catch(err){
    if(status) status.textContent = 'Could not copy URL: ' + (err?.message || err);
  }
}

async function refreshServerStatus(){
  const dot = $('#server-status-dot');
  const text = $('#server-status-text');
  const urlEl = $('#obs-overlay-url');
  try{
    const r = await fetch('/healthz', {cache:'no-store'});
    const ok = r.ok;
    if(dot) dot.style.background = ok ? '#31d27c' : '#ff6b6b';
    if(text) text.textContent = ok ? (window.pitchcastDesktop?.isDesktop ? 'Desktop server running locally.' : 'Server online.') : 'Server offline.';
  }catch{
    if(dot) dot.style.background = '#ff6b6b';
    if(text) text.textContent = 'Server offline.';
  }
  if(urlEl) urlEl.textContent = `http://localhost:${location.port || '3000'}/?obs=1`;
}

function commitTeamLogoField(el) {
  if (!el || el.tagName !== 'INPUT' || el.dataset?.key !== 'logo' || !el.dataset?.team) return;
  const side = el.dataset.team;
  const url = String(el.value || '').trim();
  if (el.value !== url) el.value = url;
  const current = String(state.logos?.[side] ?? state[side]?.logoUrl ?? '').trim();
  if (url !== current) sync.update({ logos: { [side]: url }, [side]: { logoUrl: url } });
}

function commitJerseyNumberField(el) {
  if (!el || el.tagName !== 'INPUT' || el.dataset?.key !== 'num') return;
  // Save the exact digit string (including "00", "20", "99", "100"); never
  // truncate to one digit, coerce, or reset to the row index. Dedupe against
  // current roster state to avoid loops.
  const value = String(el.value ?? '').replace(/\D/g, '').slice(0, 3);
  if (el.value !== value) el.value = value;
  if (el.dataset.player) {
    const side = el.dataset.player, index = Number(el.dataset.index);
    const xi = roster(side).map(p => ({ ...p }));
    if (xi[index] && String(xi[index].num ?? '') !== value) {
      xi[index].num = value;
      commitRoster(side, xi, benchRoster(side));
    }
  } else if (el.dataset.benchPlayer) {
    const side = el.dataset.benchPlayer, index = Number(el.dataset.index);
    const bench = benchRoster(side).map(p => ({ ...p }));
    if (bench[index] && String(bench[index].num ?? '') !== value) {
      bench[index].num = value;
      commitRoster(side, roster(side), bench);
    }
  }
}

function commitPhotoUrlField(el) {
  if (!el || el.tagName !== 'INPUT' || el.dataset?.key !== 'photo') return;
  const value = String(el.value || '').trim();
  if (el.dataset.player) {
    const side = el.dataset.player, index = Number(el.dataset.index);
    const xi = roster(side).map(p => ({ ...p }));
    if (xi[index] && String(xi[index].photo || '') !== value) {
      xi[index].photo = value;
      commitRoster(side, xi, benchRoster(side));
    }
  } else if (el.dataset.benchPlayer) {
    const side = el.dataset.benchPlayer, index = Number(el.dataset.index);
    const bench = benchRoster(side).map(p => ({ ...p }));
    if (bench[index] && String(bench[index].photo || '') !== value) {
      bench[index].photo = value;
      commitRoster(side, roster(side), bench);
    }
  }
}

function wireDirector(){
  // Track native <select> dropdowns and deferred lineup rebuilds so background
  // sync/clock updates never destroy focused inputs or open dropdowns.
  document.addEventListener('pointerdown', (e) => {
    pointerDownActive = true;
    selectDropdownOpen = !!(e.target?.closest?.('select'));
  }, true);
  const endPointer = () => { pointerDownActive = false; };
  window.addEventListener('pointerup', endPointer, true);
  window.addEventListener('pointercancel', endPointer, true);
  document.addEventListener('change', (e) => {
    if (e.target?.tagName === 'SELECT') selectDropdownOpen = false;
  }, true);
  document.addEventListener('keydown', (e) => {
    if (['Escape', 'Enter', 'Tab'].includes(e.key)) selectDropdownOpen = false;
  }, true);
  window.addEventListener('blur', () => { selectDropdownOpen = false; pointerDownActive = false; });
  document.addEventListener('focusout', (e) => {
    const target = e.target;
    if (target?.dataset?.key === 'num') {
      setTimeout(() => { if (target.isConnected) commitJerseyNumberField(target); }, 0);
    }
    if (target?.dataset?.key === 'photo') {
      setTimeout(() => { if (target.isConnected) commitPhotoUrlField(target); }, 0);
    }
    if (target?.dataset?.key === 'logo' && target.dataset?.team) {
      setTimeout(() => { if (target.isConnected) commitTeamLogoField(target); }, 0);
    }
    if (target?.closest?.('[data-pane="lineups"], [data-pane="match"], #standings-editor')) {
      setTimeout(flushPendingEditorRefresh, 0);
    }
  });
  // Photo URL saves on change/paste/blur (trimmed) — never on every keystroke.
  document.addEventListener('paste', (e) => {
    const target = e.target;
    if (target?.dataset?.key === 'photo') {
      setTimeout(() => { if (target.isConnected) commitPhotoUrlField(target); }, 0);
    }
    if (target?.dataset?.key === 'logo' && target.dataset?.team) {
      setTimeout(() => { if (target.isConnected) commitTeamLogoField(target); }, 0);
    }
  });

  // Robust tab switching (delegation + direct handlers)
  const bindTabs = () => {
    $$('.tab[data-tab]').forEach(tab=>{
      tab.type = 'button';
      tab.onclick = (e)=>{ e.preventDefault(); e.stopPropagation(); setActiveTab(tab.dataset.tab); };
    });
  };
  bindTabs();
  document.addEventListener('click', (e)=>{
    const tab = e.target?.closest?.('.tab[data-tab]');
    if(!tab) return;
    e.preventDefault();
    setActiveTab(tab.dataset.tab);
  }, true);
  // ensure correct initial mode (match is default active)
  setActiveTab(($('.tab.active')?.dataset.tab) || 'match');

  // Hide broken remote badge/photo previews cleanly without rewriting state or
  // reloading media; restore automatically if the URL is later fixed.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.closest('#director-preview, #asset-library')) {
      img.dataset.pcBroken = '1';
      img.style.visibility = 'hidden';
    }
  }, true);
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.dataset.pcBroken) {
      delete img.dataset.pcBroken;
      img.style.visibility = '';
    }
  }, true);

  /* ===== P2: Director Hotkeys (only in Director mode, customizable) ===== */
  const HOTKEY_GUARD = 'input, textarea, select, [contenteditable="true"]';
  document.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const inField = !!(e.target?.closest?.(HOTKEY_GUARD) || e.target?.closest?.('.hotkeys-modal') || e.target?.closest?.('.hotkeys-cheatsheet-modal'));

    // Preview -> Take controls (work even when preview toggle itself is focused).
    if (e.key === 'Escape' && stagedGraphic) {
      e.preventDefault();
      discardStagedGraphic();
      return;
    }
    if (e.key === 'Enter' && stagedGraphic && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      // Let Enter behave normally inside text inputs/textareas/contenteditable.
      if (!inField) {
        e.preventDefault();
        takeStagedGraphic();
        return;
      }
    }

    if (e.key === 'Escape' && document.querySelector('.hotkeys-cheatsheet-modal')) {
      e.preventDefault();
      closeHotkeyCheatSheet();
      return;
    }
    const isQuestion = e.key === '?' || (e.key === '/' && e.shiftKey) || (e.code === 'Slash' && e.shiftKey);
    if (isQuestion) {
      if (inField || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      openHotkeyCheatSheet();
      return;
    }
    // Never intercept keystrokes while typing (e.g. "2" in a jersey # field
    // used to be swallowed by case '2' → setLineupView('away'), turning "20" into "0").
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (inField) return;
    const prefs = loadHotkeyPrefs();
    if (!prefs.enabled) return;
    const side = e.shiftKey ? 'away' : ($('#bc-side')?.value === 'away' ? 'away' : 'home');
    const k = normalizeHotkeyKey(e.key);
    if (!k) return;
    const action = Object.entries(prefs.bindings).find(([id, key]) => key === k && hotkeyEnabled(prefs, id))?.[0];
    if (!action) return;
    e.preventDefault();
    switch(action){
      case 'clock':
        if(state.clockRunning){
          const elapsed = state.clockStartedAt ? Math.floor((Date.now() - Number(state.clockStartedAt)) / 1000) : 0;
          const base = (Number(state.clockBaseSec ?? state.clockBaseSeconds) || 0) + elapsed;
          sync.update({ clockRunning:false, clockStartedAt:null, clockBaseSec:base, clockBaseSeconds:base, clockSec:base, clockSeconds:base });
        } else {
          sync.update({ clockRunning:true, clockStartedAt:Date.now(), clockBaseSec:Number(state.clockSec ?? state.clockSeconds ?? 0) || 0, clockBaseSeconds:Number(state.clockSec ?? state.clockSeconds ?? 0) || 0 });
        }
        break;
      case 'goal': openRosterEventModal('goal', side); break; // Shift+key = Away
      case 'yellow': openRosterEventModal('card', side, 'yellow'); break;
      case 'red': openRosterEventModal('card', side, 'red'); break;
      case 'offside': triggerOffside(side); break;
      case 'wipe': sync.trigger({type:'replay',overlay:'replay',label: state.channelName || 'LIVE', duration:autoHideDurationMs('wipe')}); activateCardProgress('wipe'); break;
      case 'clear': wipeAndClearOverlays(); break;
      case 'lineupHome': setLineupView('home'); break;
      case 'lineupAway': setLineupView('away'); break;
      case 'lineupBoth': setLineupView('both'); break;
    }
  });

  // Mini 16:9 Preview Monitor (Director only)
  const preCard = $('#mini-preview-card');
  const preBackdrop = preCard?.querySelector('.mini-preview-backdrop');
  const preToggle = $('#mini-preview-toggle');
  const preBtn = $('#mini-preview-hide');
  const preFrame = $('#mini-obs-preview');
  const updateMiniPreviewScale = () => {
    if(!preBackdrop || !preFrame) return;
    const scale = preBackdrop.clientWidth / 1920;
    if(scale > 0) preFrame.style.transform = `scale(${scale})`;
  };
  const setPreviewVisible = (show) => {
    if(!preBackdrop) return;
    preBackdrop.classList.toggle('show', !!show);
    // The Live Preview Monitor already renders the scorebug; hide the redundant
    // top scorebug bar whenever the monitor is visible (~210px reclaimed).
    $('#director-preview')?.classList.toggle('hidden-by-preview', !!show);
    if(preToggle) preToggle.checked = !!show;
    if(preBtn) preBtn.textContent = show ? 'Hide Preview' : 'Show Preview';
    if(show) updateMiniPreviewScale();
  };
  if(preCard){
    setPreviewVisible(true);
    preToggle?.addEventListener('change', e => setPreviewVisible(e.target.checked));
    preBtn?.addEventListener('click', () => setPreviewVisible(!preBackdrop?.classList.contains('show')));
    window.addEventListener('resize', updateMiniPreviewScale);
    setTimeout(updateMiniPreviewScale, 0);
  }

  $('#open-pair')?.addEventListener('click',openPairModal);
  const obsBtn=$('#obs-open'); if(obsBtn) obsBtn.onclick=()=>window.open('/?obs=1','pitchcast-obs');
  $('#launch-obs-btn')?.addEventListener('click',launchObsFromUi);
  $('#copy-obs-url-btn')?.addEventListener('click',copyObsUrlFromUi);
  $('#network-info')?.addEventListener('click',e=>{
    const btn=e.target?.closest?.('[data-copy-network]'); if(!btn) return;
    const which=btn.dataset.copyNetwork, url=networkUrls[which];
    if(!url){ toast('Network URL is still loading.'); return; }
    copyTextToClipboard(url).then(ok=>{
      if(ok){
        const orig=btn.textContent;
        btn.textContent='✓ Copied'; btn.classList.add('copied');
        setTimeout(()=>{ btn.textContent=orig; btn.classList.remove('copied'); }, 1600);
        toast(`${which==='phone'?'Phone':'OBS'} URL copied`);
      } else toast('Could not copy URL — select it manually.');
    });
  });
  $('#hotkeys-manage-btn')?.addEventListener('click',openHotkeysModal);
  $('#hotkeys-cheatsheet-btn')?.addEventListener('click',openHotkeyCheatSheet);
  updateHotkeyLegend();
  refreshServerStatus();
  setInterval(refreshServerStatus, 5000);

  $$('[data-team]').forEach(el=>el.addEventListener('change',()=>{
    const side=el.dataset.team,key=el.dataset.key;
    if(key==='teamNames'){
      const name=String(el.value||'');
      sync.update({teamNames:{[side]:name}, [side]:{name}});
    } else if(key==='abbreviations'){
      const abbr=String(el.value||'').toUpperCase().slice(0,3);
      el.value=abbr;
      sync.update({abbreviations:{[side]:abbr}, [side]:{abbr}});
    } else if(key==='primary'||key==='secondary'){
      const colorKey = key==='primary' ? 'primaryColor' : 'secondaryColor';
      sync.update({kitColors:{[side]:{[key]:el.value}}, [side]:{[colorKey]:el.value}});
    } else if(key==='logo'){
      commitTeamLogoField(el);
    }
  }));
  $('#score-home')?.addEventListener('change',e=>sync.update({scores:{home:Math.max(0,Number(e.target.value)||0)}}));
  $('#score-away')?.addEventListener('change',e=>sync.update({scores:{away:Math.max(0,Number(e.target.value)||0)}}));
  $('#clock')?.addEventListener('change',e=>{
    const val=Math.max(0,Number(e.target.value)||0);
    sync.update({clockSeconds:val,clockSec:val,clockBaseSec:val,clockBaseSeconds:val,clockStartedAt:state.clockRunning?Date.now():null});
  });
  $('#stoppage')?.addEventListener('change',e=>sync.update({stoppageTime:Math.max(0,Number(e.target.value)||0)}));
  $('#period')?.addEventListener('change',e=>sync.update({period:e.target.value}));
  $('#clock-toggle')?.addEventListener('click',()=>{
    if(state.clockRunning){
      const elapsed = state.clockStartedAt ? Math.floor((Date.now() - Number(state.clockStartedAt)) / 1000) : 0;
      const base = (Number(state.clockBaseSec ?? state.clockBaseSeconds) || 0) + elapsed;
      sync.update({ clockRunning:false, clockStartedAt:null, clockBaseSec:base, clockBaseSeconds:base, clockSec:base, clockSeconds:base });
    } else {
      sync.update({ clockRunning:true, clockStartedAt:Date.now(), clockBaseSec:Number(state.clockSec ?? state.clockSeconds ?? 0) || 0, clockBaseSeconds:Number(state.clockSec ?? state.clockSeconds ?? 0) || 0 });
    }
  });
  $('#clock-reset')?.addEventListener('click',()=>{
    if(!confirm('Reset the match clock to 00:00? This affects the live broadcast.')) return;
    const val=0;
    sync.update({clockSeconds:val,clockSec:val,clockBaseSec:val,clockBaseSeconds:val,clockStartedAt:state.clockRunning?Date.now():null,clockRunning:false});
  });
  $('#wrap-up-match')?.addEventListener('click',wrapUpMatch);
  $('#wrap-up-auto-standings')?.addEventListener('change',(e)=>{ e.target.dataset.userSet='1'; });
  syncWrapUpStandingsDefault();
  $('#full-time-wrap-btn')?.addEventListener('click',()=>{ if(fullTimeWrapActive) stopFullTimeWrap(); else startFullTimeWrap(); });
  updateFullTimeWrapUi();
  $('#show-starting-soon')?.addEventListener('click',showStartingSoonSlate);
  $('#hide-starting-soon')?.addEventListener('click',hideStartingSoonSlate);
  $('#show-mode-select')?.addEventListener('change',(e)=>updateShowMode({ active: e.target.value }));
  $('#show-mode-subtitle')?.addEventListener('change',(e)=>updateShowMode({ subtitle: String(e.target.value||'').slice(0,60) }));
  $('#show-points-show')?.addEventListener('click',showTalkingPointsStrip);
  $('#show-points-hide')?.addEventListener('click',()=>{
    sync.update({ activeOverlayTriggers: { showPoints: null } });
    toast('Talking Points strip hidden');
  });
  $('#show-up-next-btn')?.addEventListener('click',showUpNextTeaser);
  $('#show-up-next-hide')?.addEventListener('click',()=>{
    sync.update({ activeOverlayTriggers: { upNext: null } });
    toast('Up Next card hidden');
  });
  $('#scorebug-toggle')?.addEventListener('click',()=>sync.update({activeOverlayTriggers:{scoreboard:state.activeOverlayTriggers?.scoreboard===false}}));
  $('#toggle-scorebug')?.addEventListener('click',()=>sync.update({activeOverlayTriggers:{scoreboard:state.activeOverlayTriggers?.scoreboard===false}}));

  /* Extra time / penalties */
  $$('[data-match-phase]').forEach(b=>b.onclick=()=>setMatchPhase(b.dataset.matchPhase));
  $$('[data-pen-step]').forEach(b=>b.onclick=()=>penaltyStep(b.dataset.penStep));
  $$('[data-pen-bar-toggle]').forEach(b=>b.onclick=()=>togglePenaltyBoard());
  [['pen-home','home'],['pen-away','away'],['pen-round','round']].forEach(([id,key])=>{
    $('#'+id)?.addEventListener('change',e=>{
      const value=Math.max(0,Math.floor(Number(e.target.value)||0));
      if(key==='round'){ updatePenalties({round:Math.max(1,value)}); return; }
      const cur=penaltiesState();
      const kicks={homeKicks:cur.homeKicks,awayKicks:cur.awayKicks};
      kicks[key==='home'?'homeKicks':'awayKicks']=Array(Math.min(12,value)).fill('goal');
      updatePenalties(kicks);
    });
  });

  const clampAddedTime = (val)=>Math.max(1, Math.min(15, Math.floor(Number(val)||1)));
  const readAddedTimeInput = ()=>clampAddedTime($('#added-time-input')?.value || state.addedTime || 1);
  const setAddedTimeBoard = (active)=>{
    const next = readAddedTimeInput();
    const inp = $('#added-time-input');
    if (inp) inp.value = String(next);
    sync.update({
      addedTime: next,
      activeOverlayTriggers: { ...(state.activeOverlayTriggers || {}), addedTimeBoard: !!active }
    });
  };
  $('#added-time-show')?.addEventListener('click',()=>setAddedTimeBoard(true));
  $('#added-time-hide')?.addEventListener('click',()=>setAddedTimeBoard(false));
  $('#added-time-input')?.addEventListener('change',e=>{
    const next = clampAddedTime(e.target.value);
    e.target.value = String(next);
    sync.update({ addedTime: next });
  });
  const syncAgg = ()=>sync.update({aggregate:{
    enabled: !!$('#agg-enabled')?.checked,
    home: Math.max(0, Math.floor(Number($('#agg-home')?.value)||0)),
    away: Math.max(0, Math.floor(Number($('#agg-away')?.value)||0)),
  }});
  $('#agg-enabled')?.addEventListener('change',syncAgg);
  $('#agg-home')?.addEventListener('change',syncAgg);
  $('#agg-away')?.addEventListener('change',syncAgg);

  const showVar = (status, title, sub='')=>sync.trigger({type:'var',overlay:'var',active:true,status,title,sub,duration:5000});
  $('#var-check')?.addEventListener('click',()=>showVar('check','CHECKING PLAY','VAR reviewing the play'));
  $('#var-goal')?.addEventListener('click',()=>showVar('goal','GOAL CONFIRMED','Decision: goal stands'));
  $('#var-no-goal')?.addEventListener('click',()=>showVar('no-goal','GOAL DISALLOWED','Decision: no goal'));
  $('#var-no-penalty')?.addEventListener('click',()=>showVar('no-penalty','NO PENALTY','Decision overturned'));
  $('#var-hide')?.addEventListener('click',()=>sync.update({activeOverlayTriggers:{var:null},activeOverlays:{var:null}}));

  $('#btn-reset-new-match')?.addEventListener('click',()=>{
    if(!confirm('Reset for a new match? This clears score, clock, added time, red cards, event log, penalties, stats, and active overlays. Team names/logos/theme/ticker/presets/standings will be kept.')) return;
    clearTimeout(lineupHideTimer); lineupHideTimer=null;
    clearSpotlightTimersFor();
    stopLineupShowcase();
    const freshXi = (s) => roster(s).map(p => ({ ...p, stats: PC.defaultPlayerStats() }));
    const freshBench = (s) => benchRoster(s).map(p => ({ ...p, stats: PC.defaultPlayerStats() }));
    const hXi = freshXi('home'), aXi = freshXi('away'), hB = freshBench('home'), aB = freshBench('away');
    sync.update({
      home: { ...(state.home||{}), xi: hXi, bench: hB },
      away: { ...(state.away||{}), xi: aXi, bench: aB },
      lineups: { home: hXi.map(legacyPlayer), away: aXi.map(legacyPlayer) },
      bench: { home: hB.map(legacyPlayer), away: aB.map(legacyPlayer) },
      scores:{home:0,away:0},
      clockSeconds:0, clockSec:0, clockBaseSec:0, clockBaseSeconds:0, clockStartedAt:null, clockRunning:false,
      period:'PRE', stoppageTime:0, addedTime:0,
      redCards:{home:0,away:0},
      eventLog:[],
      lastAppliedStandingsMatchId:'',
      penalties:freshPenalties(),
      stats:{possession:{home:50,away:50},shots:{home:0,away:0},shotsOnTarget:{home:0,away:0},corners:{home:0,away:0},fouls:{home:0,away:0},offsides:{home:0,away:0},yellowCards:{home:0,away:0},redCards:{home:0,away:0},saves:{home:0,away:0}},
      analytics: PC.defaultAnalytics(),
      activeOverlay:null,
      activeOverlayTriggers:{goal:null,card:null,substitution:null,lowerThird:null,var:null,offside:null,replay:null,liveWipe:null,highlightWipe:null,gridGraphic:null,penalties:null,matchday:null,referee:null,fixtures:null,form:null,standings:null,lineup:false,lineupShowcase:false,stats:false,...spotlightNullMap(),scoreboard:state.activeOverlayTriggers?.scoreboard!==false,channelBug:state.activeOverlayTriggers?.channelBug!==false,addedTimeBoard:false},
      activeOverlays:{scoreboard:state.activeOverlayTriggers?.scoreboard!==false,lineup:null,stats:false,lowerThird:null,var:null,eventBanner:null,ticker:!!state.ticker?.visible,liveWipe:null,highlightWipe:null,gridGraphic:null,penalties:null},
    });
    try{ localStorage.removeItem(LAST_APPLIED_STANDINGS_KEY); }catch{}
    const stStatus=$('#standings-apply-status'); if(stStatus) stStatus.textContent='New match reset — standings apply guard cleared.';
    toast('New match reset complete. Theme, logos, ticker, presets and standings kept.');
  });

  $$('[data-event-label-preset]').forEach(b=>b.addEventListener('click',()=>applyEventLabelPreset(b.dataset.eventLabelPreset)));
  $$('[data-event-label]').forEach(el=>el.addEventListener('change',()=>commitEventLabelField(el)));
  loadPreviewTakePref();
  renderStagedGraphic();
  $('#preview-take-toggle')?.addEventListener('change', (e) => setPreviewTakeEnabled(!!e.target.checked));
  $('#staged-take-btn')?.addEventListener('click', takeStagedGraphic);
  $('#staged-discard-btn')?.addEventListener('click', () => discardStagedGraphic());
  $$('[data-event]').forEach(b=>b.onclick=()=>handleEventName(b.dataset.event));
  $$('[data-broadcast-trigger]').forEach(b=>b.onclick=()=>triggerBroadcastOverlay(b.dataset.broadcastTrigger));
  $('#toggle-channel-bug')?.addEventListener('click',toggleChannelBug);
  $('#match-undo-btn')?.addEventListener('click',undoLastEvent);
  wireLineupViewButtons();
  wireLineupBuilder();
  $('#standings-add')?.addEventListener('click',()=>{
    const rows=standingsRows();
    rows.push({team:'New Club',p:'0',gd:'0',pts:'0'});
    commitStandings(rows);
  });
  $('#standings-apply-result')?.addEventListener('click',()=>applyResultToStandings({source:'manual'}));
  $('#standings-editor')?.addEventListener('click',(e)=>{
    const b=e.target.closest?.('[data-standings-remove]'); if(!b) return;
    const rows=standingsRows(); rows.splice(Number(b.dataset.standingsRemove),1); commitStandings(rows);
  });
  $('#standings-editor')?.addEventListener('change',(e)=>{
    const el=e.target.closest?.('[data-standings-row][data-standings-key]'); if(!el) return;
    const rows=standingsRows(); const row=rows[Number(el.dataset.standingsRow)]; if(!row) return;
    row[el.dataset.standingsKey]=el.value; commitStandings(rows);
  });
  $('#clear-overlays')?.addEventListener('click',wipeAndClearOverlays);
  $('#clear-side')?.addEventListener('click',wipeAndClearOverlays);
  $('#event-undo-btn')?.addEventListener('click',undoLastEvent);
  $('#event-log-clear-btn')?.addEventListener('click',clearEventLog);
  $('#btn-export-json')?.addEventListener('click',exportMatchJson);
  $('#btn-import-json')?.addEventListener('click',()=>$('#import-json-file')?.click());
  wireTournamentSwitcher();
  wireTeamPresets();
  wireFixtures();
  wireLowerThirdPlaylist();
  wireSponsorRotation();
  wireSponsorLogoRotation();
  wireMatchReport();
  $('#import-json-file')?.addEventListener('change',e=>{ importMatchJson(e.target.files?.[0]); e.target.value=''; });
  $('#player-photo-file')?.addEventListener('change',e=>{
    const file=e.target.files?.[0];
    const target=pendingPlayerPhotoTarget;
    pendingPlayerPhotoTarget=null;
    e.target.value='';
    if(file && target) applyPlayerPhotoUpload(file,target);
  });

  $('#formation-home')?.addEventListener('change',e=>sync.update({home:{formation:e.target.value},formation:{home:e.target.value},lineupFormation:{home:e.target.value}}));
  $('#formation-away')?.addEventListener('change',e=>sync.update({away:{formation:e.target.value},formation:{away:e.target.value},lineupFormation:{away:e.target.value}}));
  $$('[data-add-player]').forEach(btn=>btn.onclick=()=>{
    const side=btn.dataset.addPlayer;
    const xi=roster(side); xi.push({id:'xi_'+Date.now()+Math.random(),num:'',name:'',pos:'CM',x:50,y:46,captain:false,yellow:0,red:0});
    commitRoster(side, xi, benchRoster(side));
  });
  $$('[data-add-bench]').forEach(btn=>btn.onclick=()=>{
    const side=btn.dataset.addBench;
    const b=benchRoster(side); b.push({id:'bench_'+Date.now()+Math.random(),num:'',name:'',pos:'CM',x:50,y:50,captain:false,yellow:0,red:0});
    commitRoster(side, roster(side), b);
  });
  document.addEventListener('change',e=>{
    const t=e.target;
    if(t.dataset?.key === 'photo'){ commitPhotoUrlField(t); return; }
    if(t.dataset?.key === 'num'){ commitJerseyNumberField(t); return; }
    if(t.dataset?.player){
      const side=t.dataset.player,index=Number(t.dataset.index),key=t.dataset.key;
      const xi=roster(side).map(p=>({...p}));
      if(xi[index]){ xi[index][key]=t.value; commitRoster(side, xi, benchRoster(side)); }
      return;
    }
    if(t.dataset?.benchPlayer){
      const side=t.dataset.benchPlayer,index=Number(t.dataset.index),key=t.dataset.key;
      const bench=benchRoster(side).map(p=>({...p}));
      if(bench[index]){ bench[index][key]=t.value; commitRoster(side, roster(side), bench); }
    }
  });
  document.addEventListener('click',e=>{
    // Preset Trigger/Delete are handled only by the #preset-list delegated
    // listener below; handling them here too made each click fire twice.
    const up=e.target.closest?.('[data-upload-player],[data-upload-bench],[data-upload-logo]'); if(up){
      if(up.dataset.uploadLogo) pendingPlayerPhotoTarget={type:'logo',side:up.dataset.uploadLogo};
      else if(up.dataset.uploadBench) pendingPlayerPhotoTarget={type:'bench',side:up.dataset.uploadBench,index:Number(up.dataset.index)};
      else pendingPlayerPhotoTarget={type:'xi',side:up.dataset.uploadPlayer,index:Number(up.dataset.index)};
      $('#player-photo-file')?.click();
      return;
    }
    const cap=e.target.closest?.('[data-captain]'); if(cap){
      const side=cap.dataset.captain, idx=Number(cap.dataset.index);
      const xi=roster(side).map((p,i)=>({...p,captain:i===idx?!p.captain:false}));
      commitRoster(side, xi, benchRoster(side));
      return;
    }
    const b=e.target.closest?.('[data-remove-player]'); if(b){
      const side=b.dataset.removePlayer,index=Number(b.dataset.index);
      const xi=roster(side).filter((_,i)=>i!==index);
      commitRoster(side, xi, benchRoster(side));
      return;
    }
    const rb=e.target.closest?.('[data-remove-bench]'); if(rb){
      const side=rb.dataset.removeBench,index=Number(rb.dataset.index);
      const bench=benchRoster(side).filter((_,i)=>i!==index);
      commitRoster(side, roster(side), bench);
    }
  });
  $('#toggle-lineup')?.addEventListener('click',toggleLineup);
  $('#toggle-lineup-side')?.addEventListener('click',toggleLineup);
  $('#auto-update-lineup')?.addEventListener('change',e=>sync.update({autoUpdateLineup:e.target.checked}));
  $('#auto-stats-goal')?.addEventListener('change',e=>sync.update({autoStatsOnGoal:e.target.checked}));
  $('#lineup-card-style')?.addEventListener('change',e=>sync.update({lineupCardStyle:e.target.value==='jerseys'?'jerseys':'cards'}));
  $('#lineup-display-mode')?.addEventListener('change',e=>{
    const next=e.target.value==='showcase'?'showcase':'wave';
    sync.update({lineupDisplayMode:next});
    const liveView=lineupViewResolved();
    if(liveView && liveView!=='both'){
      if(next==='showcase') startLineupShowcase(liveView);
      else stopLineupShowcase();
    }
  });
  $$('[data-lineup-style]').forEach(btn=>{
    btn.onclick=()=>{
      const next = btn.dataset.lineupStyle === 'showcase' ? 'showcase' : 'wave';
      sync.update({ lineupDisplayMode: next });
      const liveView = lineupViewResolved();
      if(liveView && liveView !== 'both'){
        if(next === 'showcase') startLineupShowcase(liveView);
        else stopLineupShowcase();
      }
    };
  });
  ['home','away'].forEach(side=>{
    $('#kit-pattern-'+side)?.addEventListener('change',e=>sync.update({kitPattern:{[side]:e.target.value},[side]:{kitPattern:e.target.value}}));
    $('#manager-'+side)?.addEventListener('change',e=>sync.update({manager:{[side]:e.target.value},[side]:{manager:e.target.value}}));
    $('#goal-stinger-'+side)?.addEventListener('change',e=>sync.update({eventAssets:{goalStinger:{[side]:e.target.value}}}));
  });
  $('#asset-save-url')?.addEventListener('click',saveAssetUrlLocally);
  $('#refresh-assets')?.addEventListener('click',refreshAssetUrls);
  refreshAssetUrls();

  /* Assets & Custom Overlays tab */
  $('#asset-upload')?.addEventListener('click',uploadSelectedAsset);
  $('#refresh-assets-tab')?.addEventListener('click',refreshAssetUrls);
  $('#ticker-show')?.addEventListener('click',()=>{
    const ticker={
      visible:true,
      scroll:$('#ticker-scroll-chk')?.checked !== false,
      row1:$('#ticker-row1')?.value??state.ticker?.row1??'',
      row2:$('#ticker-row2')?.value??state.ticker?.row2??'',
      row3:$('#ticker-row3')?.value??state.ticker?.row3??'',
    };
    sync.update({ticker,activeOverlays:{ticker:true}});
  });
  $('#ticker-scroll-chk')?.addEventListener('change',(e)=>{
    sync.update({ticker:{scroll:e.target.checked}});
  });

  /* SFX stingers */
  const SFX_PREF_KEY = 'pitchcast-sfx-prefs-v1';
  const SFX_DEFAULTS = { enabled: false, volume: 0.5 };
  const loadSfxPrefs = () => {
    try {
      const raw = localStorage.getItem(SFX_PREF_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const vol = Number(parsed.volume);
      return {
        enabled: parsed.enabled === true,
        volume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : SFX_DEFAULTS.volume,
      };
    } catch { return { ...SFX_DEFAULTS }; }
  };
  const saveSfxPrefs = (prefs) => { try { localStorage.setItem(SFX_PREF_KEY, JSON.stringify(prefs)); } catch {} };
  const syncSfx = (patch) => {
    const next = { ...loadSfxPrefs(), ...(state.sfx || {}), ...(patch || {}) };
    next.enabled = next.enabled === true;
    next.volume = Math.max(0, Math.min(1, Number.isFinite(Number(next.volume)) ? Number(next.volume) : SFX_DEFAULTS.volume));
    const sfx = { enabled: next.enabled, volume: next.volume };
    saveSfxPrefs(sfx);
    sync.update({ sfx: { ...(state.sfx || {}), ...sfx } });
    syncPresetsToServer({ sfx });
    return sfx;
  };
  // Apply persisted local prefs into state/presets once (keeps default muted/off).
  {
    const localSfx = loadSfxPrefs();
    const cur = state.sfx || {};
    if (cur.enabled !== localSfx.enabled || Number(cur.volume) !== localSfx.volume) {
      sync.update({ sfx: { ...cur, ...localSfx } });
    }
    syncPresetsToServer({ sfx: localSfx });
  }
  const paintSfxUi = (sfx) => {
    const v = Math.round(Math.max(0, Math.min(1, Number(sfx?.volume ?? 0.5))) * 100);
    const en = $('#sfx-enabled'); if (en) en.checked = !!sfx?.enabled;
    const vol = $('#sfx-volume'); if (vol && document.activeElement !== vol) vol.value = String(v);
    const label = $('#sfx-volume-val'); if (label) label.textContent = `${v}%`;
  };
  paintSfxUi({ ...SFX_DEFAULTS, ...(state.sfx || {}), ...loadSfxPrefs() });
  $('#sfx-enabled')?.addEventListener('change', e => paintSfxUi(syncSfx({ enabled: e.target.checked })));
  $('#sfx-volume')?.addEventListener('input', e => { const v = $('#sfx-volume-val'); if (v) v.textContent = `${e.target.value}%`; });
  $('#sfx-volume')?.addEventListener('change', e => paintSfxUi(syncSfx({ volume: Math.max(0, Math.min(1, Number(e.target.value || 50) / 100)) })));
  // Optional URL fields (kept for compatibility with existing saved configs)
  $('#sfx-goal-url')?.addEventListener('change', e => sync.update({ sfx: { ...(state.sfx||{}), goalUrl: e.target.value.trim() } }));
  $('#sfx-card-url')?.addEventListener('change', e => sync.update({ sfx: { ...(state.sfx||{}), cardUrl: e.target.value.trim() } }));
  $('#sfx-whistle-url')?.addEventListener('change', e => sync.update({ sfx: { ...(state.sfx||{}), whistleUrl: e.target.value.trim() } }));
  $('#sfx-wipe-url')?.addEventListener('change', e => sync.update({ sfx: { ...(state.sfx||{}), wipeUrl: e.target.value.trim() } }));
  let _sfxCtx = null;
  const testSfx = (kind) => {
    const sfx = { ...loadSfxPrefs(), ...(state.sfx || {}) };
    const vol = Math.max(0, Math.min(1, Number(sfx.volume ?? 0.5)));
    const Ctx = window.AudioContext || window.webkitAudioContext; if(!Ctx) return;
    const ctx = _sfxCtx || (_sfxCtx = new Ctx());
    try { if (ctx.state === 'suspended') ctx.resume().catch(()=>{}); } catch {}
    const now = ctx.currentTime;
    const master = ctx.createGain(); master.connect(ctx.destination);
    master.gain.setValueAtTime(0.0001, now); master.gain.linearRampToValueAtTime(vol, now + 0.015);
    master.gain.setValueAtTime(vol, now + 0.55); master.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    const tone = (freq, start, dur, wave='sine', level=1, slideTo=null) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(freq, now + start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + start + dur);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, vol * level), now + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      o.connect(g); g.connect(master); o.start(now + start); o.stop(now + start + dur + 0.03);
    };
    const noiseWhoosh = (start, dur, level=0.35) => {
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0); for (let i=0;i<bufferSize;i++) data[i] = (Math.random()*2-1);
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type='bandpass';
      filter.frequency.setValueAtTime(500, now + start);
      filter.frequency.exponentialRampToValueAtTime(3200, now + start + dur * 0.55);
      filter.frequency.exponentialRampToValueAtTime(700, now + start + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now + start);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, vol * level), now + start + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      src.connect(filter); filter.connect(g); g.connect(master); src.start(now + start); src.stop(now + start + dur + 0.03);
    };
    if(kind==='goal'){ tone(220,0,0.62,'sawtooth',0.18,330); tone(440,0,0.60,'triangle',0.28,660); tone(554.37,0.04,0.56,'sine',0.22,740); tone(659.25,0.06,0.54,'sine',0.20,880); tone(880,0.10,0.45,'sine',0.12,1320); }
    else if(kind==='card'){ tone(280,0,0.22,'square',0.16,220); tone(560,0,0.18,'triangle',0.18); tone(840,0.02,0.12,'sine',0.08); }
    else if(kind==='sub'){ tone(660,0,0.18,'sine',0.22); tone(990,0.10,0.20,'sine',0.20); }
    else if(kind==='wipe'){ noiseWhoosh(0,0.50,0.34); tone(180,0,0.20,'triangle',0.06,120); }
  };
  $('#sfx-test-goal')?.addEventListener('click',()=>testSfx('goal'));
  $('#sfx-test-card')?.addEventListener('click',()=>testSfx('card'));
  $('#sfx-test-sub')?.addEventListener('click',()=>testSfx('sub'));
  $('#sfx-test-whistle')?.addEventListener('click',()=>testSfx('card')); // legacy button (Assets panel)
  $('#sfx-test-wipe')?.addEventListener('click',()=>testSfx('wipe'));
  $('#ticker-hide')?.addEventListener('click',()=>{
    sync.update({ticker:{...(state.ticker||{}),visible:false},activeOverlays:{ticker:false}});
  });
  ['ticker-row1','ticker-row2','ticker-row3'].forEach(id=>{
    $('#'+id)?.addEventListener('change',e=>{
      const key=id==='ticker-row1'?'row1':id==='ticker-row2'?'row2':'row3';
      sync.update({ticker:{[key]:e.target.value}});
    });
  });
  $('#toggle-match-ticker')?.addEventListener('click',()=>{
    const next = !state.ticker?.matchEnabled;
    sync.update({ticker:{...(state.ticker||{}), matchEnabled: next}});
  });
  $('#ticker-custom-text')?.addEventListener('change',(e)=>{
    sync.update({ticker:{...(state.ticker||{}), customText: e.target.value}});
  });
  $('#asset-library')?.addEventListener('click',e=>{
    const del=e.target.closest?.('[data-delete-asset]');
    if(del){ deleteAsset(del.dataset.deleteAsset); return; }
    const b=e.target.closest?.('[data-asset-assign]'); if(!b) return;
    assignAssetUrl(b.dataset.assetAssign,b.dataset.assetUrl);
    const s=$('#asset-upload-status'); if(s) s.textContent='Asset assigned from the library.';
  });
  [['#asset-home-logo','homeLogo'],['#asset-away-logo','awayLogo'],['#asset-goal-home','goalHome'],['#asset-goal-away','goalAway'],['#asset-sponsor-url','sponsorBug'],['#asset-competition-logo','competitionLogo']].forEach(([sel,kind])=>{
    $(sel)?.addEventListener('change',e=>assignAssetUrl(kind,e.target.value.trim()));
  });
  $('#sponsor-bug-position')?.addEventListener('change',e=>sync.update({eventAssets:{sponsorBug:{position:e.target.value}},assetsConfig:{sponsorPosition:e.target.value}}));
  const sbScaleEl=$('#sponsor-bug-scale');
  sbScaleEl?.addEventListener('input',e=>{ const v=$('#sponsor-bug-scale-val'); if(v) v.textContent=`${e.target.value}%`; });
  sbScaleEl?.addEventListener('change',e=>sync.update({eventAssets:{sponsorBug:{scale:Number(e.target.value)||100}},assetsConfig:{sponsorScale:Number(e.target.value)||100}}));
  $('#sponsor-bug-toggle')?.addEventListener('click',()=>{ const vis=!sponsorBugConfig().visible; sync.update({eventAssets:{sponsorBug:{visible:vis}},assetsConfig:{sponsorVisible:vis}}); });
  $('#preset-save')?.addEventListener('click',savePresetFromForm);
  $('#preset-clear-form')?.addEventListener('click',()=>{
    ['#preset-name','#preset-tag','#preset-title','#preset-sub','#preset-logo','#preset-venue','#preset-kickoff'].forEach(sel=>{const el=$(sel); if(el) el.value='';});
    const v=$('#preset-variant'); if(v) v.value='lower-third';
    const d=$('#preset-duration'); if(d) d.value='7';
    const h=$('#preset-hold'); if(h) h.checked=false;
    const s=$('#preset-status'); if(s) s.textContent='Form cleared. Presets sync to every device and survive server restarts.';
  });
  $('#preset-list')?.addEventListener('click',e=>{
    const trig=e.target.closest?.('[data-trigger-preset]');
    if(trig){ triggerCustomOverlayById(trig.dataset.triggerPreset); return; }
    const del=e.target.closest?.('[data-delete-preset]');
    if(del) deleteCustomOverlay(del.dataset.deletePreset);
  });
  const toggleStats=()=>{
    const turningOn=!state.activeOverlayTriggers?.stats;
    if(turningOn) clearSpotlightTimersFor(SPOTLIGHT_OVERLAY_KEYS);
    sync.update({activeOverlayTriggers:turningOn?{stats:true,...spotlightNullMap()}:{stats:false}});
  };
  $('#toggle-stats')?.addEventListener('click',toggleStats);
  $('#toggle-stats-side')?.addEventListener('click',toggleStats);

  $$('[data-stat]').forEach(el=>el.addEventListener('change',()=>{
    const key=el.dataset.stat; const side=el.dataset.side;
    let val = Number(el.value)||0;
    if(key==='possession'){
      val = Math.max(0, Math.min(100, val));
      const other = side==='home' ? 'away' : 'home';
      sync.update({stats:{possession:{[side]:val,[other]:Math.max(0,100-val)}}});
      return;
    }
    sync.update({stats:{[key]:{[side]:val}}});
  }));
  wirePlayerStatsPanel();
  wireAnalyticsPanel();
  wireAutoHideTimers();
  $$('.skin-btn').forEach(b=>b.onclick=()=>sync.update({activeTheme:b.dataset.skin}));
  [['skin-bg','bg'],['skin-fg','fg'],['skin-accent','accent'],['skin-accent2','accent2']].forEach(([id,key])=>{
    $('#'+id)?.addEventListener('change',e=>sync.update({activeTheme:'custom',skin:{[key]:e.target.value}}));
  });
  $('#skin-corner')?.addEventListener('change',e=>sync.update({activeTheme:'custom',skin:{corner:e.target.value}}));
  $('#skin-motion')?.addEventListener('change',e=>sync.update({activeTheme:'custom',skin:{motion:e.target.value}}));

  $('#brand-kit-export')?.addEventListener('click', exportBrandKit);
  $('#brand-kit-import-btn')?.addEventListener('click', ()=>{ $('#brand-kit-file')?.click(); });
  $('#brand-kit-file')?.addEventListener('change', e=>{ importBrandKit(e.target.files?.[0]); });

  loadNetworkInfo();
}
/* ============================================================
   DIRECTOR-ONLY VISUAL LINEUP GRID BUILDER (NEVER IN OBS)
   ============================================================ */
let lbActiveSide = 'home';
let lbIsDragging = false;

function renderLineupBuilder() {
  // WS/clock updates call renderDirector() constantly. Never destroy the node
  // that currently owns the pointer capture mid-drag (causes snap-back).
  if (lbIsDragging) return;
  const host = $('#lb-nodes');
  if (!host) return;
  const players = resolveLineupPositions(roster(lbActiveSide), formationFor(lbActiveSide));
  host.innerHTML = players.map((p, i) => `
    <div class="lb-node" data-lb-idx="${i}" style="left:${p.x}%;top:${p.y}%">
      <b>${esc(jerseyNum(p, i + 1))}</b>
      <small>${esc(p.pos || 'XI')}</small>
      <span>${esc(p.name || 'Player')}</span>
    </div>`).join('');
  $('#lb-side-home')?.classList.toggle('active', lbActiveSide === 'home');
  $('#lb-side-away')?.classList.toggle('active', lbActiveSide === 'away');
}

function wireLineupBuilder() {
  const pitch = $('#lb-pitch');
  const nodesHost = $('#lb-nodes');
  if (!pitch || !nodesHost) return;

  $('#lb-side-home')?.addEventListener('click', () => { lbActiveSide = 'home'; renderLineupBuilder(); renderTeamPresetList(); });
  $('#lb-side-away')?.addEventListener('click', () => { lbActiveSide = 'away'; renderLineupBuilder(); renderTeamPresetList(); });

  $('#lb-show-grid')?.addEventListener('change', (e) => {
    pitch.classList.toggle('show-grid', e.target.checked);
  });

  $('#lb-reset-auto')?.addEventListener('click', () => {
    const team = state[lbActiveSide] ? { ...state[lbActiveSide] } : null;
    if (!team || !Array.isArray(team.xi)) return;
    team.xi = team.xi.map(({ customX, customY, ...rest }) => rest);
    sync.update({ [lbActiveSide]: team });
    renderLineupBuilder();
  });

  $('#lb-reset-lineup')?.addEventListener('click', () => {
    const side = lbActiveSide === 'away' ? 'away' : 'home';
    const defaults = defaultState();
    const xi = (defaults[side]?.xi || []).map(p => ({ ...p }));
    const bench = (defaults[side]?.bench || []).map(p => ({ ...p }));
    commitRoster(side, xi, bench);
    renderLineupBuilder();
    toast(`${side === 'home' ? 'Home' : 'Away'} lineup reset`);
  });

  let dragIdx = null;
  const snapVal = (v) => ($('#lb-snap-grid')?.checked ? Math.round(v / 2) * 2 : Math.round(v * 10) / 10);

  nodesHost.addEventListener('pointerdown', (e) => {
    const node = e.target.closest('.lb-node');
    if (!node) return;
    lbIsDragging = true;
    dragIdx = Number(node.dataset.lbIdx);
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
  });

  nodesHost.addEventListener('pointermove', (e) => {
    if (dragIdx === null) return;
    const node = nodesHost.querySelector(`[data-lb-idx="${dragIdx}"]`);
    if (!node) return;
    const rect = pitch.getBoundingClientRect();
    let x = ((e.clientX - rect.left) / rect.width) * 100;
    let y = ((e.clientY - rect.top) / rect.height) * 100;
    x = Math.max(8, Math.min(92, snapVal(x)));
    y = Math.max(10, Math.min(92, snapVal(y)));
    node.style.left = `${x}%`;
    node.style.top = `${y}%`;
    node.dataset.x = x;
    node.dataset.y = y;
  });

  const endDrag = () => {
    if (dragIdx === null) { lbIsDragging = false; return; }
    const node = nodesHost.querySelector(`[data-lb-idx="${dragIdx}"]`);
    if (node && node.dataset.x !== undefined) {
      const x = Number(node.dataset.x);
      const y = Number(node.dataset.y);
      const team = state[lbActiveSide] ? { ...state[lbActiveSide] } : null;
      if (team && Array.isArray(team.xi) && team.xi[dragIdx]) {
        team.xi = team.xi.map((p, i) => i === dragIdx ? { ...p, customX: x, customY: y } : p);
        sync.update({ [lbActiveSide]: team });
      }
    }
    dragIdx = null;
    // Commit first, then re-enable rendering so the freshly-synced state paints.
    lbIsDragging = false;
  };

  nodesHost.addEventListener('pointerup', endDrag);
  nodesHost.addEventListener('pointercancel', endDrag);
}

/* ============================================================
   ASSETS & CUSTOM OVERLAYS (Director tab + OBS sponsor bug)
   ============================================================ */
let assetLibrary=[];
function customOverlays(){ return Array.isArray(state.customOverlays)?state.customOverlays:[]; }
function presetVariantLabel(v){
  return {'lower-third':'Custom Lower-Third','title-card':'Match Title / Scoreboard Intro','full-time':'Full-Time Summary'}[v]||'Custom Lower-Third';
}
function makePresetId(){
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
}
function assignAssetUrl(kind,url){
  const value=String(url||'');
  if(kind==='homeLogo') { sync.update({logos:{home:value},home:{logoUrl:value}}); return; }
  if(kind==='awayLogo') { sync.update({logos:{away:value},away:{logoUrl:value}}); return; }
  if(kind==='goalHome') sync.update({eventAssets:{goalStinger:{home:value}},assetsConfig:{goalStingerUrl:value}});
  else if(kind==='goalAway') sync.update({eventAssets:{goalStinger:{away:value}}});
  else if(kind==='sponsorBug') sync.update({eventAssets:{sponsorBug:{url:value,visible:!!value}},assetsConfig:{sponsorBugUrl:value,sponsorVisible:!!value,sponsorPosition:state.assetsConfig?.sponsorPosition||state.eventAssets?.sponsorBug?.position||'top-right',sponsorScale:state.assetsConfig?.sponsorScale||state.eventAssets?.sponsorBug?.scale||100}});
  else if(kind==='competitionLogo'){
    sync.update({eventAssets:{competitionLogo:value},assetsConfig:{channelLogoUrl:value}});
    const logoInput=$('#preset-logo'); if(logoInput) logoInput.value=value;
  }
}
function assetUrlOf(a){
  return a?.url||`/assets/${encodeURIComponent(a?.filename||a?.id||a?.name||'')}`;
}
function renderAssetLibrary(){
  const box=$('#asset-library'); if(!box) return;
  if(!assetLibrary.length){
    box.innerHTML=`<div class="tiny muted">No assets uploaded yet. Upload a crest, sponsor bug or transparent animation above.</div>`;
    return;
  }
  box.innerHTML=assetLibrary.map(a=>{
    const url=assetUrlOf(a), name=a.name||a.id||url, type=String(a.type||'');
    const isVideo=/\.(webm|mp4)(?:\?|$)/i.test(url)||type.startsWith('video/');
    const isImage=/\.(png|jpe?g|svg|gif|webp)(?:\?|$)/i.test(url)||type.startsWith('image/');
    const thumb=isVideo
      ? `<video src="${esc(url)}" autoplay muted loop playsinline preload="metadata"></video>`
      : isImage?`<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<div class="asset-thumb-icon">📁</div>`;
    const btn=(action,label)=>`<button class="btn sm" data-asset-assign="${action}" data-asset-url="${esc(url)}">${label}</button>`;
    const filename=String(a.filename||a.id||a.name||'');
    const del=filename?`<button class="btn sm bad icon-btn asset-delete-btn" data-delete-asset="${esc(filename)}" title="Remove ${esc(name)}" aria-label="Remove ${esc(name)}">🗑</button>`:'';
    return `<div class="asset-item"><div class="asset-thumb">${thumb}</div><div class="asset-name" title="${esc(name)}">${esc(name)}</div><div class="asset-actions">${btn('homeLogo','Home logo')}${btn('awayLogo','Away logo')}${btn('goalHome','Goal H')}${btn('goalAway','Goal A')}${btn('sponsorBug','Sponsor')}${btn('competitionLogo','Comp logo')}${del}</div></div>`;
  }).join('');
  renderSponsorRotationStatus();
}
function assetMatchesUrl(value,url){
  const v=String(value||'');
  return !!v && (v===url || (!url.startsWith('data:') && v.endsWith(`/assets/${encodeURIComponent(filenameForAsset(url))}`)));
}
function filenameForAsset(url){
  const name=(String(url||'').split('/assets/')[1]||'').split('?')[0];
  try{ return decodeURIComponent(name); }
  catch{ return name; }
}
function clearDeletedAssetSlots(url){
  const patch={};
  const clearNested=(group,key)=>{
    if(isObj(state[group]) && assetMatchesUrl(state[group][key],url)){
      patch[group]={...(patch[group]||{}),[key]:''};
    }
  };
  clearNested('logos','home');
  clearNested('logos','away');
  clearNested('home','logoUrl');
  clearNested('away','logoUrl');
  const ea=state.eventAssets||{}, ac=state.assetsConfig||{};
  const goal=isObj(ea.goalStinger)?ea.goalStinger:{};
  if(assetMatchesUrl(goal.home,url)||assetMatchesUrl(ac.goalStingerUrl,url)){
    patch.eventAssets={goalStinger:{...(ea.goalStinger||{}),home:''}};
    patch.assetsConfig={goalStingerUrl:''};
  }else if(assetMatchesUrl(goal.away,url)){
    patch.eventAssets={goalStinger:{...(ea.goalStinger||{}),away:''}};
  }
  const sb=isObj(ea.sponsorBug)?ea.sponsorBug:{};
  if(assetMatchesUrl(sb.url,url)||assetMatchesUrl(ac.sponsorBugUrl,url)){
    patch.eventAssets={...(patch.eventAssets||{}),sponsorBug:{...sb,url:'',visible:false}};
    patch.assetsConfig={...(patch.assetsConfig||{}),sponsorBugUrl:'',sponsorVisible:false};
  }
  const chan=ea.competitionLogo||ac.channelLogoUrl||'';
  if(assetMatchesUrl(chan,url)){
    patch.eventAssets={...(patch.eventAssets||{}),competitionLogo:''};
    patch.assetsConfig={...(patch.assetsConfig||{}),channelLogoUrl:''};
    const logoInput=$('#preset-logo');
    if(logoInput && assetMatchesUrl(logoInput.value,url)) logoInput.value='';
  }
  if(Object.keys(patch).length) sync.update(patch);
}
async function deleteAsset(filename){
  const name=String(filename||'');
  if(!name || name.includes('/') || name.includes('\\') || name==='.' || name==='..') return;
  const entry=assetLibrary.find(a=>String(a.filename||a.id||a.name)===name);
  const url=entry?assetUrlOf(entry):`/assets/${encodeURIComponent(name)}`;
  try{
    const r=await fetch(`/api/assets/${encodeURIComponent(name)}`,{method:'DELETE'});
    const data=await r.json().catch(()=>null);
    if(!r.ok) throw new Error(data?.error||`HTTP ${r.status}`);
  }catch(err){
    toast(`Could not remove ${name}: ${err?.message||'delete failed'}`);
    return;
  }
  assetLibrary=assetLibrary.filter(a=>String(a.filename||a.id||a.name)!==name);
  clearDeletedAssetSlots(url);
  const list=$('#asset-urls');
  if(list) list.innerHTML=assetLibrary.map(a=>`<option value="${esc(assetUrlOf(a))}"></option>`).join('');
  renderAssetLibrary();
  toast(`Removed asset ${entry?.name||name}`);
}
function renderPresetList(){
  const box=$('#preset-list'); if(!box) return;
  const list=customOverlays();
  box.innerHTML=list.length?list.map(p=>{
    const label=presetVariantLabel(p.variant);
    const name=String(p.name||p.title||'Custom overlay').trim();
    const title=String(p.title||'').trim();
    const showTitle=title && title.toLowerCase()!==name.toLowerCase();
    const typeClass=p.variant==='full-time'?'full-time':(p.variant==='title-card'?'title-card':'');
    return `<div class="preset-item">
      <div class="preset-copy">
        <div class="preset-meta"><span class="preset-type ${typeClass}">${esc(label)}</span>${showTitle?`<span class="preset-title">${esc(title)}</span>`:''}</div>
        <strong>${esc(name)}</strong>
        ${p.sub?`<small>${esc(p.sub)}</small>`:''}
      </div>
      <div class="preset-actions">
        <button class="btn sm primary" data-trigger-preset="${esc(p.id)}">▶ Trigger</button>
        <button class="btn sm bad icon-btn" data-delete-preset="${esc(p.id)}" title="Delete preset" aria-label="Delete preset">×</button>
      </div>
    </div>`;
  }).join(''):`<div class="tiny muted">No saved presets yet. Build one above and press “Save preset”.</div>`;
}
function savePresetFromForm(){
  const status=$('#preset-status');
  const val=(sel)=>{const el=$(sel); return el?el.value.trim():'';};
  const variant=['lower-third','title-card','full-time'].includes(val('#preset-variant'))?val('#preset-variant'):'lower-third';
  const preset={
    id:makePresetId(),
    name:val('#preset-name'),
    variant,
    tag:val('#preset-tag'),
    title:val('#preset-title'),
    sub:val('#preset-sub'),
    logoUrl:val('#preset-logo'),
    venue:val('#preset-venue'),
    kickoff:val('#preset-kickoff'),
    duration:Math.max(1000,Math.min(60000,(Number(val('#preset-duration'))||7)*1000)),
    hold:!!$('#preset-hold')?.checked,
  };
  if(!preset.name) preset.name=preset.title||preset.tag||'Custom overlay';
  if(!preset.title&&!preset.sub&&!preset.tag){ if(status) status.textContent='Add a title, subtitle or tag before saving.'; return; }
  sync.update({customOverlays:[...customOverlays(),preset]});
  if(status) status.textContent=`Saved “${preset.name}” — trigger it with one click below.`;
}
function deleteCustomOverlay(id){
  sync.update({customOverlays:customOverlays().filter(p=>p.id!==id)});
}
function triggerCustomOverlay(preset){
  if(!preset) return;
  const variant=['lower-third','title-card','full-time'].includes(preset.variant)?preset.variant:'lower-third';
  if(variant==='title-card'&&state.activeOverlayTriggers?.scoreboard===false){
    sync.update({activeOverlayTriggers:{scoreboard:true}});
  }
  const payload={
    type:'lowerThird',overlay:'lowerThird',presetId:preset.id,variant,
    tag:String(preset.tag||''),title:String(preset.title||''),sub:String(preset.sub||''),
    logoUrl:String(preset.logoUrl||''),venue:String(preset.venue||''),kickoff:String(preset.kickoff||''),
  };
  if(preset.hold) payload.hold=true;
  else if(Number(preset.duration)>0) payload.duration=Number(preset.duration);
  // Mirror into both legacy maps immediately. The server reconciles them, but
  // the sender/phone/OBS preview needs a single consistent local source too.
  state.activeOverlayTriggers={...(state.activeOverlayTriggers||{}),lowerThird:payload};
  state.activeOverlays={...(state.activeOverlays||{}),lowerThird:payload};
  sync.trigger(payload);
}
function triggerCustomOverlayById(id){
  triggerCustomOverlay(customOverlays().find(p=>p.id===id));
}
function warnLargeUploadFile(file){
  const limit = 2 * 1024 * 1024;
  if(!file || file.size <= limit) return true;
  const mb = (file.size / (1024 * 1024)).toFixed(1);
  const msg = `⚠️ "${file.name}" is ${mb} MB (>2 MB). Large images slow OBS overlays on older laptops — resize to ≤1000px or save as compressed JPEG/PNG first.`;
  toast(msg);
  return confirm(`${msg}\n\nUpload anyway?`);
}
async function uploadSelectedAsset(){
  const fileInput=$('#asset-file'), status=$('#asset-upload-status');
  const file=fileInput?.files?.[0];
  if(!file){ if(status) status.textContent='Choose a file first, then upload.'; return; }
  if(!warnLargeUploadFile(file)){ if(status) status.textContent='Upload cancelled — compress or resize the file and try again.'; return; }
  const target=$('#asset-assign-target')?.value||'none';
  if(status) status.textContent=`Uploading ${file.name}…`;
  try{
    const fd=new FormData(); fd.append('file',file);
    const r=await fetch('/api/assets',{method:'POST',body:fd});
    const data=await r.json().catch(()=>null);
    const url=data?.asset?.url||data?.url;
    if(!r.ok||!url) throw new Error(data?.error||`Upload failed (${r.status})`);
    if(target!=='none') assignAssetUrl(target,url);
    if(fileInput) fileInput.value='';
    await refreshAssetUrls();
    if(status) status.textContent=`Uploaded ${data?.asset?.name||data?.name||file.name}${target!=='none'?' and assigned.':' — assign it from the library below.'}`;
  }catch(err){
    if(status) status.textContent=`Upload failed: ${err.message}`;
  }
}
async function saveAssetUrlLocally(){
  const inp=$('#asset-url-input'), status=$('#asset-upload-status');
  const raw=String(inp?.value||'').trim();
  if(!/^https?:\/\/\S+$/i.test(raw)){
    if(status) status.textContent='Paste a full http(s) image URL first.';
    return;
  }
  const target=$('#asset-assign-target')?.value||'none';
  let url=raw, note='';
  try{
    const r=await fetch(raw,{mode:'cors'});
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob=await r.blob();
    if(!blob.type.startsWith('image/')) throw new Error('Not an image');
    const fd=new FormData(); fd.append('file',blob,'remote-image');
    const up=await fetch('/api/assets',{method:'POST',body:fd});
    const data=await up.json().catch(()=>null);
    const saved=(up.ok && (data?.asset?.url||data?.url)) || '';
    if(saved) url=saved;
  }catch(err){
    note=`CORS/network blocked (${err?.message||'blocked'}) — keeping direct URL.`;
  }
  if(target!=='none') assignAssetUrl(target,url);
  if(inp) inp.value='';
  await refreshAssetUrls();
  if(status) status.textContent=note || (url.startsWith('/assets/') ? `Saved local asset ${url}${target!=='none'?' and assigned.':'.'}` : `Using direct URL ${url}${target!=='none'?' and assigned.':'.'}`);
}
function readFileAsDataUrl(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||''));
    reader.onerror=()=>reject(reader.error||new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
let pendingPlayerPhotoTarget=null;
async function applyPlayerPhotoUpload(file,target){
  if(!file||!target) return;
  if(!warnLargeUploadFile(file)){ toast('Upload cancelled — use a smaller JPEG/PNG (≤2 MB) for smooth OBS playback.'); return; }
  let url='';
  try{
    const fd=new FormData(); fd.append('file',file);
    const r=await fetch('/api/assets',{method:'POST',body:fd});
    const data=await r.json().catch(()=>null);
    if(r.ok) url=data?.asset?.url||data?.url||'';
  }catch{}
  if(!url){
    try{ url=await readFileAsDataUrl(file); }
    catch(err){ console.warn('Image upload failed:',err); return; }
  }
  const {side,index,type}=target;
  if(type==='logo'){
    sync.update({logos:{[side]:url}, [side]:{logoUrl:url}});
    const inp=$(`[data-team="${side}"][data-key="logo"]`);
    if(inp && document.activeElement!==inp) inp.value=url;
  }else if(type==='bench'){
    const bench=benchRoster(side).map(p=>({...p}));
    if(bench[index]){ bench[index].photo=url; commitRoster(side,roster(side),bench); }
  }else{
    const xi=roster(side).map(p=>({...p}));
    if(xi[index]){ xi[index].photo=url; commitRoster(side,xi,benchRoster(side)); }
  }
}
async function refreshAssetUrls(){
  const list=$('#asset-urls');
  if(!list&&!$('#asset-library')) return;
  try{
    const r=await fetch('/api/assets'); if(!r.ok) throw new Error('bad response');
    const data=await r.json().catch(()=>null);
    assetLibrary=(Array.isArray(data)?data:(Array.isArray(data?.assets)?data.assets:[])).filter(a=>!String(a?.name||a?.id||a?.filename||'').startsWith('.'));
    if(list) list.innerHTML=assetLibrary.map(a=>`<option value="${esc(assetUrlOf(a))}"></option>`).join('');
    renderAssetLibrary();
  }catch{}
}
let networkUrls = { phone: '', obs: '' };
async function loadNetworkInfo(){
  const el=$('#network-info'); if(!el) return;
  try{
    const r=await fetch('/api/network-info'); if(!r.ok) throw new Error('bad response');
    const info=await r.json();
    networkUrls = {
      phone: String(info?.urls?.mobilePhoneRemote || ''),
      obs: String(info?.urls?.obsBrowserSource || ''),
    };
    el.innerHTML=`<div><b>LAN IP:</b> <span class="mono">${esc(info.lanIp)}</span></div>
      <div class="net-url-row"><div><b>Phone:</b><br><span class="mono">${esc(networkUrls.phone)}</span></div><button type="button" class="net-copy-btn" data-copy-network="phone" title="Copy Phone URL">📋 Copy</button></div>
      <div class="net-url-row"><div><b>OBS:</b><br><span class="mono">${esc(networkUrls.obs)}</span></div><button type="button" class="net-copy-btn" data-copy-network="obs" title="Copy OBS URL">📋 Copy</button></div>`;
    const toggle=$('#pair-pin-enabled'), input=$('#pair-pin-input'), gen=$('#pair-pin-generate'), save=$('#pair-pin-save'), status=$('#pair-pin-status');
    const setStatus=(msg)=>{ if(status) status.textContent=msg; };
    if(toggle&&input&&gen&&save){
      const syncControls=()=>{ input.disabled=!toggle.checked; gen.disabled=!toggle.checked; };
      toggle.checked=!!info.pinEnabled;
      input.value=info.pin||'';
      syncControls();
      setStatus(info.pinEnabled?'PIN enabled — LAN phones must scan the QR or open the PIN link.':'PIN disabled — LAN phones connect without a PIN.');
      toggle.onchange=()=>{
        if(toggle.checked&&!/^\d{4,6}$/.test(input.value.trim())) input.value=String(Math.floor(100000+Math.random()*900000));
        syncControls();
        setStatus(toggle.checked?'Enter or generate a 4–6 digit PIN, then click Save PIN.':'Uncheck to disable; click Save PIN to apply.');
      };
      gen.onclick=()=>{ input.value=String(Math.floor(100000+Math.random()*900000)); };
      save.onclick=async()=>{
        const pin=toggle.checked?input.value.trim():'';
        if(toggle.checked&&!/^\d{4,6}$/.test(pin)){ setStatus('PIN must be 4–6 digits.'); return; }
        save.disabled=true;
        try{
          const res=await fetch('/api/pairing-pin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin})});
          const data=await res.json().catch(()=>null);
          if(!res.ok||!data?.ok) throw new Error(data?.error||'Could not save PIN');
          await loadNetworkInfo();
          setStatus(data.pinEnabled?`PIN enabled: ${data.pin} — included in the phone QR.`:'PIN disabled.');
          toast(data.pinEnabled?'Pairing PIN enabled':'Pairing PIN disabled');
        }catch(err){
          setStatus(err?.message||'Could not save PIN');
        }finally{
          save.disabled=false;
        }
      };
    }
  }catch{
    el.textContent='Network info unavailable. Open from the server, not file://.';
  }
}

/* ============================================================
   IN-APP UPDATE NOTIFICATIONS (GitHub Releases via /api/check-update)
   ============================================================ */
const UPDATE_DISMISS_KEY = 'pitchcast-dismissed-update-version';
let updateInfo = null;
let updateCheckBusy = false;

function openUpdateRelease(url) {
  const value = String(url || '');
  if (!/^https?:\/\//i.test(value)) return;
  if (window.pitchcastDesktop?.openExternal) {
    try {
      Promise.resolve(window.pitchcastDesktop.openExternal(value))
        .catch(() => window.open(value, '_blank', 'noopener,noreferrer'));
      return;
    } catch {}
  }
  window.open(value, '_blank', 'noopener,noreferrer');
}
function renderUpdateBanner(info, forceShow = false) {
  const banner = $('#update-banner'), text = $('#update-banner-text'), view = $('#update-view-btn');
  if (!banner || !text) return;
  const ver = String(info?.latestVersion || '').replace(/^v/i, '');
  let dismissed = '';
  try { dismissed = localStorage.getItem(UPDATE_DISMISS_KEY) || ''; } catch {}
  const show = !!info?.updateAvailable && !!ver && (forceShow || dismissed !== ver);
  banner.classList.toggle('hidden', !show);
  if (show) {
    text.textContent = `Update available: v${ver}`;
    if (view) view.dataset.releaseUrl = info.releaseUrl || '';
  }
}
async function checkForUpdates({ manual = false, force = false } = {}) {
  if (updateCheckBusy && !manual) return null;
  updateCheckBusy = true;
  const btn = $('#check-updates-btn');
  if (manual && btn) { btn.disabled = true; btn.textContent = '↻ Checking…'; }
  try {
    const res = await fetch(`/api/check-update${force ? '?force=1' : ''}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    updateInfo = info;
    renderUpdateBanner(info, manual);
    if (manual) {
      if (info.updateAvailable) toast(`Update available: v${info.latestVersion}`);
      else if (info.offline) toast('Update check unavailable (offline)');
      else toast(`Up to date · v${info.currentVersion}`);
    }
    return info;
  } catch {
    if (manual) toast('Update check unavailable (offline)');
    return null;
  } finally {
    updateCheckBusy = false;
    if (manual && btn) { btn.disabled = false; btn.textContent = '↻ Check for updates'; }
  }
}
function wireUpdateNotifications() {
  $('#check-updates-btn')?.addEventListener('click', () => checkForUpdates({ manual: true, force: true }));
  $('#update-view-btn')?.addEventListener('click', (e) => openUpdateRelease(e.currentTarget?.dataset?.releaseUrl || updateInfo?.releaseUrl));
  $('#update-dismiss-btn')?.addEventListener('click', () => {
    const ver = String(updateInfo?.latestVersion || '').replace(/^v/i, '');
    try { if (ver) localStorage.setItem(UPDATE_DISMISS_KEY, ver); } catch {}
    $('#update-banner')?.classList.add('hidden');
  });
  // Non-blocking startup check a few seconds after the Director Deck loads.
  setTimeout(() => { checkForUpdates(); }, 4000);
}

/* ============================================================
   v1.6.0 — COPY HELPER, TEAM PRESETS, MATCH REPORT, HOTKEYS
   ============================================================ */
async function copyTextToClipboard(text){
  const value=String(text||'');
  if(!value) return false;
  try{ if(window.pitchcastDesktop?.copyText){ await window.pitchcastDesktop.copyText(value); return true; } }catch{}
  try{ if(navigator.clipboard?.writeText){ await navigator.clipboard.writeText(value); return true; } }catch{}
  try{
    const ta=document.createElement('textarea');
    ta.value=value; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.select();
    const ok=document.execCommand('copy'); ta.remove();
    return !!ok;
  }catch{ return false; }
}
function downloadBlobFile(filename, blob){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download=filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}
function downloadTextFile(filename, text, mime='text/plain;charset=utf-8'){
  downloadBlobFile(filename, new Blob([text], {type:mime}));
}
function safeHexColor(value, fallback='#1e40af'){
  const v=String(value||'').trim();
  return /^#[0-9a-f]{3,8}$/i.test(v)?v:fallback;
}

/* ---- Server-synced presets (localStorage mirror + /api/presets) ---- */
let presetsSyncGeneration = 0;
let presetsPutChain = Promise.resolve();
const TOURNAMENTS_KEY = 'pitchcast-tournaments-v1';
let tournamentsStore = { activeId: 't_default', items: [] };

function normalizeTournamentSnapshot(data){
  const d = isObj(data) ? data : {};
  const standingsRows = Array.isArray(d?.standings?.rows) ? d.standings.rows.slice(0, 20).map(r=>({team:String(r?.team||''),p:String(r?.p??''),gd:String(r?.gd??''),pts:String(r?.pts??''),...(r&&r.w!==undefined?{w:String(r.w)}:{}),...(r&&r.d!==undefined?{d:String(r.d)}:{}),...(r&&r.l!==undefined?{l:String(r.l)}:{}),...(r&&r.gf!==undefined?{gf:String(r.gf)}:{}),...(r&&r.ga!==undefined?{ga:String(r.ga)}:{})})) : [];
  const teamPresetsList = Array.isArray(d.teamPresets) ? d.teamPresets.filter(x=>x&&typeof x==='object'&&x.name) : [];
  const queue = Array.isArray(d.matchQueue) ? d.matchQueue.filter(x=>x&&typeof x==='object'&&(x.home||x.away)).map(normalizeFixtureRecord) : [];
  const lowerThirdsList = Array.isArray(d.lowerThirds) ? d.lowerThirds.filter(x=>x&&typeof x==='object'&&(x.title||x.sub)) : [];
  const sponsors = isObj(d.sponsors) ? {
    enabled: !!d.sponsors.enabled,
    position: d.sponsors.position === 'ticker' ? 'ticker' : 'scorebug',
    intervalSec: Math.max(10, Math.min(120, Math.round(Number(d.sponsors.intervalSec)||30))),
    items: Array.isArray(d.sponsors.items) ? d.sponsors.items.slice(0,12).map((it,i)=>{ const o=isObj(it)?it:{}; const src=String(o.src||o.url||'').trim(); if(!src) return null; return {id:String(o.id||`sp_${i+1}`), name:String(o.name||'').trim().slice(0,40), src}; }).filter(Boolean) : [],
  } : { enabled:false, position:'scorebug', intervalSec:30, items:[] };
  const ticker = { customText: String(d?.ticker?.customText || '').slice(0,160) };
  const skin = isObj(d.skin) ? { ...d.skin } : {};
  return {
    standings: { rows: standingsRows },
    lastAppliedStandingsMatchId: d.lastAppliedStandingsMatchId == null ? null : String(d.lastAppliedStandingsMatchId),
    matchQueue: queue,
    teamPresets: teamPresetsList,
    lowerThirds: lowerThirdsList,
    sponsors,
    ticker,
    activeTheme: String(d.activeTheme || 'pl'),
    skin,
  };
}
function captureTournamentSnapshot(){
  const local = collectLocalPresets();
  const standingsRows = Array.isArray(state?.standings?.rows) ? state.standings.rows : [];
  return normalizeTournamentSnapshot({
    standings: { rows: standingsRows },
    lastAppliedStandingsMatchId: state?.lastAppliedStandingsMatchId ?? null,
    matchQueue: local.matchQueue || local.fixtures || [],
    teamPresets: local.teamPresets || [],
    lowerThirds: local.lowerThirds || [],
    sponsors: local.sponsors || state?.sponsors || { enabled:false, position:'scorebug', intervalSec:30, items:[] },
    ticker: { customText: state?.ticker?.customText || '' },
    activeTheme: state?.activeTheme || 'pl',
    skin: state?.skin || {},
  });
}
function defaultTournamentSnapshot(){
  return normalizeTournamentSnapshot({
    standings:{rows:[]}, lastAppliedStandingsMatchId:null, matchQueue:[], teamPresets:[], lowerThirds:[],
    sponsors:{enabled:false,position:'scorebug',intervalSec:30,items:[]}, ticker:{customText:''}, activeTheme:'pl', skin:{}
  });
}
function normalizeTournamentsStore(raw){
  const src = isObj(raw) ? raw : {};
  let items = Array.isArray(src.items) ? src.items.map((t,i)=>{
    if(!isObj(t)) return null;
    return {
      id: String(t.id || `t_${Date.now().toString(36)}_${i}`),
      name: String(t.name || `Tournament ${i+1}`).trim().slice(0, 60) || `Tournament ${i+1}`,
      updatedAt: String(t.updatedAt || new Date().toISOString()),
      data: normalizeTournamentSnapshot(t.data),
    };
  }).filter(Boolean) : [];
  if(!items.length){
    items = [{ id:'t_default', name:'Default Tournament', updatedAt:new Date().toISOString(), data:captureTournamentSnapshot() }];
  }
  let activeId = String(src.activeId || items[0].id);
  if(!items.some(t=>t.id===activeId)) activeId = items[0].id;
  return { activeId, items };
}
function loadTournamentsStore(){
  try{
    const raw = localStorage.getItem(TOURNAMENTS_KEY);
    if(raw){
      tournamentsStore = normalizeTournamentsStore(JSON.parse(raw));
      return tournamentsStore;
    }
  }catch{}
  // First run migration: create Default Tournament from current live/local state.
  tournamentsStore = normalizeTournamentsStore({ activeId:'t_default', items:[{ id:'t_default', name:'Default Tournament', updatedAt:new Date().toISOString(), data:captureTournamentSnapshot() }] });
  saveTournamentsStore();
  return tournamentsStore;
}
function saveTournamentsStore(){
  try{ localStorage.setItem(TOURNAMENTS_KEY, JSON.stringify(tournamentsStore)); }catch{}
}
function activeTournament(){
  return tournamentsStore.items.find(t=>t.id===tournamentsStore.activeId) || tournamentsStore.items[0] || null;
}
function syncActiveTournamentSnapshot(extraPatch){
  loadTournamentsStore();
  const t = activeTournament();
  if(!t) return;
  t.data = normalizeTournamentSnapshot({ ...captureTournamentSnapshot(), ...(isObj(extraPatch)?extraPatch:{}) });
  t.updatedAt = new Date().toISOString();
  saveTournamentsStore();
}

async function switchTournament(targetId){
  loadTournamentsStore();
  if(tournamentsStore.activeId === targetId) return;

  if(state.clockRunning){
    if(!confirm('Clock is running. Switch tournament anyway?')){
      renderTournamentSwitcher();
      return;
    }
  }

  // 1. Save the current tournament's live state into its snapshot.
  syncActiveTournamentSnapshot();

  // 2. Switch the pointer.
  tournamentsStore.activeId = targetId;
  saveTournamentsStore();

  // 3. Load the target tournament into the live view.
  applyTournamentToView(activeTournament());
}

function applyTournamentToView(t){
  if(!t) return;
  const d = t.data;

  // Mirror the snapshot into the per-subsystem localStorage keys.
  try{ localStorage.setItem(TEAM_PRESET_KEY, JSON.stringify(d.teamPresets)); }catch{}
  try{
    const json = JSON.stringify(d.matchQueue);
    localStorage.setItem(FIXTURE_KEY, json);
    localStorage.setItem(MATCH_QUEUE_KEY, json);
  }catch{}
  try{ localStorage.setItem(LOWER_THIRD_KEY, JSON.stringify(d.lowerThirds)); }catch{}
  try{ localStorage.setItem(SPONSORS_KEY, JSON.stringify(d.sponsors)); }catch{}
  try{
    if(d.lastAppliedStandingsMatchId) localStorage.setItem(LAST_APPLIED_STANDINGS_KEY, String(d.lastAppliedStandingsMatchId));
    else localStorage.removeItem(LAST_APPLIED_STANDINGS_KEY);
  }catch{}

  const scoreboardOn = state.activeOverlayTriggers?.scoreboard !== false;
  // Update live state with the snapshot + reset match-in-progress fields so
  // nothing from a previous match leaks into the new tournament's broadcast.
  const patch = {
    standings: d.standings,
    lastAppliedStandingsMatchId: d.lastAppliedStandingsMatchId,
    sponsors: d.sponsors,
    activeTheme: d.activeTheme,
    skin: d.skin,
    ticker: { ...(state.ticker||{}), customText: d.ticker.customText, visible: false },
    // Reset match state (full clock reset so nothing leaks between matches)
    scores: { home: 0, away: 0 },
    clockSeconds: 0,
    clockSec: 0,
    clockBaseSec: 0,
    clockBaseSeconds: 0,
    clockStartedAt: null,
    clockRunning: false,
    stoppageTime: 0,
    period: 'PRE',
    eventLog: [],
    // Explicit null/false keys so deep-merge clears every overlay trigger.
    activeOverlay: null,
    activeStudioScene: null,
    activeOverlayTriggers: {
      goal: null, card: null, substitution: null, lowerThird: null, var: null,
      offside: null, liveWipe: null, highlightWipe: null, gridGraphic: null,
      penalties: null, matchday: null, referee: null, fixtures: null,
      form: null, standings: null, lineup: false, lineupShowcase: null,
      stats: false, ...spotlightNullMap(), scoreboard: scoreboardOn,
    },
    activeOverlays: {
      scoreboard: scoreboardOn, lineup: null, stats: false, lowerThird: null, var: null,
      eventBanner: null, ticker: false, liveWipe: null, highlightWipe: null,
      gridGraphic: null, penalties: null, offside: null, replay: null, lineupShowcase: null,
    },
  };

  // Push to server and other clients (OBS, Matchday Queue, Team Presets, Standings).
  sync.update(patch);
  syncPresetsToServer();

  // Refresh in-memory mirrors from the updated localStorage.
  loadTeamPresets();
  loadFixtures();
  loadLowerThirdItems();

  // Re-render the Director Deck UI.
  renderDirector();
  renderTournamentSwitcher();
  renderTeamPresetList();
  renderFixtureList();
  renderLowerThirdPlaylist();
  renderSponsorsUI();

  toast(`Switched to: ${t.name}`);
}

function wireTournamentSwitcher(){
  renderTournamentSwitcher();
  $('#tournament-select')?.addEventListener('change', e => {
    switchTournament(e.target.value);
  });
  $('#tournament-new-btn')?.addEventListener('click', () => {
    const name = prompt('Enter new tournament name:');
    if(!name || !name.trim()) return;
    loadTournamentsStore();
    const id = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,5)}`;
    tournamentsStore.items.push({
      id,
      name: name.trim().slice(0, 60),
      updatedAt: new Date().toISOString(),
      data: defaultTournamentSnapshot()
    });
    saveTournamentsStore();
    switchTournament(id);
  });
  $('#tournament-manage-btn')?.addEventListener('click', () => {
    loadTournamentsStore();
    const t = activeTournament();
    if(!t) return;
    openTournamentManageModal(t);
  });
}

function openTournamentManageModal(t){
  document.querySelector('.tournament-manage-backdrop')?.remove();
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop tournament-manage-backdrop';
  overlay.innerHTML=`<div class="modal" style="max-width:420px;width:min(420px,92vw)">
    <div class="modal-head"><h2>🏆 Manage tournament</h2><button class="btn icon" id="tm-close">×</button></div>
    <div class="tiny muted" style="margin-bottom:12px">${esc(t.name)} · updated ${esc(String(t.updatedAt||'').slice(0,10))}</div>
    <div class="row">
      <input id="tm-name-input" value="${esc(t.name)}" placeholder="Tournament name" maxlength="60">
      <button class="btn primary" id="tm-rename">Rename</button>
    </div>
    <div class="row" style="margin-top:12px;justify-content:space-between">
      <span class="tiny muted">${tournamentsStore.items.length<=1?'Last tournament — cannot delete':'Deleting also removes its saved data.'}</span>
      <button class="btn bad" id="tm-delete" ${tournamentsStore.items.length<=1?'disabled':''}>🗑 Delete</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const close=()=>overlay.remove();
  $('#tm-close',overlay).onclick=close;
  overlay.onclick=(e)=>{ if(e.target===overlay) close(); };
  $('#tm-rename',overlay).onclick=()=>{
    const nameEl=$('#tm-name-input',overlay);
    const name=String(nameEl?.value||'').trim().slice(0,60);
    if(!name){ toast('Enter a tournament name first.'); nameEl?.focus(); return; }
    t.name=name;
    t.updatedAt=new Date().toISOString();
    saveTournamentsStore();
    renderTournamentSwitcher();
    syncPresetsToServer();
    toast(`Tournament renamed to: ${name}`);
    close();
  };
  $('#tm-delete',overlay).onclick=()=>{
    if(tournamentsStore.items.length<=1){ toast('Cannot delete the last remaining tournament.'); return; }
    if(!confirm(`Delete tournament "${t.name}" and all its data? This cannot be undone.`)) return;
    const idx=tournamentsStore.items.findIndex(x=>x.id===t.id);
    if(idx>=0) tournamentsStore.items.splice(idx,1);
    tournamentsStore.activeId=tournamentsStore.items[0].id;
    saveTournamentsStore();
    close();
    applyTournamentToView(activeTournament());
    toast('Tournament deleted');
  };
}

function renderTournamentSwitcher(){
  const sel = $('#tournament-select'); if(!sel) return;
  loadTournamentsStore();
  const cur = String(tournamentsStore.activeId || '');
  sel.innerHTML = tournamentsStore.items.map(t=>`<option value="${esc(t.id)}"${t.id===cur?' selected':''}>${esc(t.name)}</option>`).join('');
}
function isEmptyServerPresets(presets){
  return Array.isArray(presets?.teamPresets) && presets.teamPresets.length===0
    && Array.isArray(presets?.fixtures) && presets.fixtures.length===0
    && Array.isArray(presets?.lowerThirds) && presets.lowerThirds.length===0
    && presets?.hotkeys==null
    && !isObj(presets?.sponsors)
    && !isObj(presets?.tournaments);
}
function collectLocalPresets(){
  let team=[], fixture=[], lt=[], hk=null, ah=null, sfx=null, sponsors=null, matchQueue=[];
  try{ const p=JSON.parse(localStorage.getItem(TEAM_PRESET_KEY)||'[]'); team=Array.isArray(p)?p.filter(x=>x&&typeof x==='object'&&x.name):[]; }catch{}
  try{ const p=JSON.parse(localStorage.getItem(FIXTURE_KEY)||'[]'); fixture=Array.isArray(p)?p.filter(x=>x&&typeof x==='object'&&(x.home||x.away)):[]; }catch{}
  try{ const p=JSON.parse(localStorage.getItem(LOWER_THIRD_KEY)||'[]'); lt=Array.isArray(p)?p.filter(x=>x&&typeof x==='object'&&(x.title||x.sub)):[]; }catch{}
  try{ const raw=localStorage.getItem(HOTKEY_PREFS_KEY); if(raw){ const p=JSON.parse(raw); if(isObj(p)) hk=p; } }catch{}
  try{ const raw=localStorage.getItem(EVENT_AUTOHIDE_KEY); if(raw){ const p=JSON.parse(raw); if(isObj(p)) ah=p; } }catch{}
  try{ const raw=localStorage.getItem('pitchcast-sfx-prefs-v1'); if(raw){ const p=JSON.parse(raw); if(isObj(p)) sfx={ enabled: p.enabled===true, volume: Math.max(0, Math.min(1, Number.isFinite(Number(p.volume)) ? Number(p.volume) : 0.5)) }; } }catch{}
  try{ const raw=localStorage.getItem(SPONSORS_KEY); if(raw){ const p=JSON.parse(raw); if(isObj(p)) sponsors=p; } }catch{}
  matchQueue = fixture;
  return { teamPresets:team, fixtures:fixture, matchQueue, lowerThirds:lt, hotkeys:hk, autoHideDurations:ah, sfx, sponsors, tournaments: tournamentsStore };
}
function syncPresetsToServer(patch){
  const payload={ ...collectLocalPresets(), ...(isObj(patch)?patch:{}) };
  // Always mirror the current tournament workspace list.
  try{ loadTournamentsStore(); payload.tournaments = tournamentsStore; }catch{}
  presetsSyncGeneration++;
  // Queue writes so a slower earlier request cannot overwrite a newer snapshot.
  presetsPutChain = presetsPutChain.then(()=>fetch('/api/presets', {
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
    keepalive:true,
  })).catch(()=>{});
}
async function hydratePresetsFromServer(){
  const generation=presetsSyncGeneration;
  try{
    const res=await fetch('/api/presets', {cache:'no-store'});
    if(!res.ok || presetsSyncGeneration!==generation) return;
    const data=await res.json();
    if(presetsSyncGeneration!==generation) return;
    const presets=isObj(data?.presets)?data.presets:null;
    if(!presets) return;
    const local=collectLocalPresets();
    if(isEmptyServerPresets(presets)){
      // First boot with an empty server file: seed from this browser's localStorage.
      if(!isEmptyServerPresets(local)) syncPresetsToServer(local);
      return;
    }
    if(Array.isArray(presets.teamPresets)){
      teamPresets=presets.teamPresets.filter(x=>x&&typeof x==='object'&&x.name);
      try{ localStorage.setItem(TEAM_PRESET_KEY, JSON.stringify(teamPresets)); }catch{}
    }
    const serverQueue = Array.isArray(presets.matchQueue) ? presets.matchQueue : (Array.isArray(presets.fixtures) ? presets.fixtures : null);
    if(Array.isArray(serverQueue)){
      fixtures=serverQueue.filter(x=>x&&typeof x==='object'&&(x.home||x.away)).map(normalizeFixtureRecord);
      try{ localStorage.setItem(FIXTURE_KEY, JSON.stringify(fixtures)); }catch{}
    }
    if(Array.isArray(presets.lowerThirds)){
      lowerThirdItems=presets.lowerThirds.filter(x=>x&&typeof x==='object'&&(x.title||x.sub));
      try{ localStorage.setItem(LOWER_THIRD_KEY, JSON.stringify(lowerThirdItems)); }catch{}
    }
    if(isObj(presets.hotkeys)){
      const base=defaultHotkeyPrefs();
      const hk=presets.hotkeys;
      const next={ enabled:hk.enabled!==false, bindings:{...base.bindings,...(isObj(hk.bindings)?hk.bindings:{})}, disabled:isObj(hk.disabled)?hk.disabled:{} };
      try{ localStorage.setItem(HOTKEY_PREFS_KEY, JSON.stringify(next)); }catch{}
    }
    if(isObj(presets.autoHideDurations)){
      try{ localStorage.setItem(EVENT_AUTOHIDE_KEY, JSON.stringify(presets.autoHideDurations)); }catch{}
      const localDur = loadAutoHideDurations();
      ['goal','card','sub','lowerThird','wipe'].forEach(key=>{
        const el=$(`#ah-${key}`);
        if(el && document.activeElement!==el) el.value=String(Math.round((localDur[key]||EVENT_AUTOHIDE_DEFAULTS[key])/1000));
      });
    }
    if(isObj(presets.sfx)){
      const sfx = {
        enabled: presets.sfx.enabled === true,
        volume: Math.max(0, Math.min(1, Number.isFinite(Number(presets.sfx.volume)) ? Number(presets.sfx.volume) : 0.5)),
      };
      try{ localStorage.setItem('pitchcast-sfx-prefs-v1', JSON.stringify(sfx)); }catch{}
      const sfxEn=$('#sfx-enabled'); if(sfxEn) sfxEn.checked = sfx.enabled;
      const sfxVol=$('#sfx-volume'); if(sfxVol && document.activeElement!==sfxVol) sfxVol.value = String(Math.round(sfx.volume*100));
      const sfxVolVal=$('#sfx-volume-val'); if(sfxVolVal) sfxVolVal.textContent = `${Math.round(sfx.volume*100)}%`;
      sync.update({ sfx: { ...(state.sfx||{}), ...sfx } });
    }
    if(isObj(presets.sponsors)){
      const sp = presets.sponsors;
      const items = Array.isArray(sp.items) ? sp.items.map((it,i)=>{ const o=isObj(it)?it:{}; const src=String(o.src||o.url||'').trim(); if(!src) return null; return {id:String(o.id||`sp_${i+1}`), name:String(o.name||'').trim().slice(0,40), src}; }).filter(Boolean).slice(0,12) : [];
      const sponsors = { enabled: !!sp.enabled, position: sp.position === 'ticker' ? 'ticker' : 'scorebug', intervalSec: Math.max(10, Math.min(120, Math.round(Number(sp.intervalSec)||30))), items };
      try{ localStorage.setItem(SPONSORS_KEY, JSON.stringify(sponsors)); }catch{}
      sync.update({ sponsors });
      renderSponsorsUI();
    }
    if(isObj(presets.tournaments)){
      tournamentsStore = normalizeTournamentsStore(presets.tournaments);
      saveTournamentsStore();
      renderTournamentSwitcher();
    }
    renderTeamPresetList();
    renderFixtureList();
    renderLowerThirdPlaylist();
    updateHotkeyLegend();
  }catch{}
}

/* ---- Brand Kit Export / Import (.json) ---- */
function exportBrandKit() {
  const local = collectLocalPresets();
  const kit = {
    version: 1,
    exportedAt: new Date().toISOString(),
    skin: {
      id: state.activeTheme || 'pl',
      vars: state.skin || {}
    },
    sponsors: local.sponsors || { enabled: false, position: 'scorebug', intervalSec: 30, items: [] },
    ticker: {
      enabled: !!state.ticker?.visible,
      customText: state.ticker?.customText || ''
    },
    timers: local.autoHideDurations || { goal: 7000, card: 5000, sub: 6000, lowerThird: 8000, wipe: 2000 },
    sfx: local.sfx || { enabled: false, volume: 0.5 },
    presets: {
      teamPresets: local.teamPresets || [],
      fixtures: local.fixtures || [],
      lowerThirds: local.lowerThirds || []
    }
  };
  const blob = new Blob([JSON.stringify(kit, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().split('T')[0];
  const skinId = String(kit.skin.id).toLowerCase();
  a.href = url;
  a.download = `pitchcast-brand-kit-${skinId}-${date}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Brand Kit exported');
}

async function importBrandKit(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const kit = JSON.parse(text);
    if (kit.version !== 1) throw new Error('Unsupported version');

    // Apply skin
    if (kit.skin) {
      const patch = { activeTheme: kit.skin.id || 'pl' };
      if (kit.skin.vars) patch.skin = kit.skin.vars;
      sync.update(patch);
    }

    // Apply sponsors
    if (kit.sponsors) {
      localStorage.setItem(SPONSORS_KEY, JSON.stringify(kit.sponsors));
      sync.update({ sponsors: kit.sponsors });
    }

    // Apply ticker
    if (kit.ticker) {
      sync.update({ ticker: { ...(state.ticker || {}), visible: !!kit.ticker.enabled, customText: kit.ticker.customText || '' } });
    }

    // Apply timers
    if (kit.timers) {
      localStorage.setItem(EVENT_AUTOHIDE_KEY, JSON.stringify(kit.timers));
    }

    // Apply SFX
    if (kit.sfx) {
      localStorage.setItem('pitchcast-sfx-prefs-v1', JSON.stringify(kit.sfx));
      sync.update({ sfx: kit.sfx });
    }

    // Apply presets
    if (kit.presets) {
      if (Array.isArray(kit.presets.teamPresets)) {
        teamPresets = kit.presets.teamPresets;
        localStorage.setItem(TEAM_PRESET_KEY, JSON.stringify(teamPresets));
      }
      if (Array.isArray(kit.presets.fixtures)) {
        fixtures = kit.presets.fixtures;
        localStorage.setItem(FIXTURE_KEY, JSON.stringify(fixtures));
      }
      if (Array.isArray(kit.presets.lowerThirds)) {
        lowerThirdItems = kit.presets.lowerThirds;
        localStorage.setItem(LOWER_THIRD_KEY, JSON.stringify(lowerThirdItems));
      }
    }

    // Final sync to server and re-render
    syncPresetsToServer();
    
    // Summary
    const skinName = { pl:'PL', laliga:'LaLiga', ucl:'UCL', custom:'Custom' }[kit.skin?.id] || (kit.skin?.id || 'Default');
    let summary = `Brand Kit loaded: ${skinName} skin`;
    if (kit.sponsors?.items?.length) summary += `, ${kit.sponsors.items.length} sponsors`;
    toast(summary);
    
    // Full re-render after a tiny delay to ensure state update propagated
    setTimeout(() => { renderDirector(); }, 50);
  } catch (err) {
    console.error(err);
    toast('Error loading Brand Kit: Invalid or malformed file');
  }
}

/* ---- Team & Match Preset Library (localStorage) ---- */
const TEAM_PRESET_KEY = 'pitchcast-team-presets-v1';
let teamPresets = [];
function loadTeamPresets(){
  try{
    const raw=localStorage.getItem(TEAM_PRESET_KEY);
    const parsed=raw?JSON.parse(raw):[];
    teamPresets=Array.isArray(parsed)?parsed.filter(p=>p&&typeof p==='object'&&p.name):[];
  }catch{ teamPresets=[]; }
  return teamPresets;
}
function persistTeamPresets(list){
  teamPresets=Array.isArray(list)?list:[];
  try{
    localStorage.setItem(TEAM_PRESET_KEY, JSON.stringify(teamPresets));
    syncActiveTournamentSnapshot({ teamPresets });
    syncPresetsToServer({teamPresets});
    return true;
  }
  catch{ toast('Could not save team presets — browser storage is full or blocked.'); return false; }
}
function captureTeamPreset(name, side){
  const s=side==='away'?'away':'home';
  const k=kit(s), logo=String(state.logos?.[s]||state[s]?.logoUrl||'');
  return {
    id:'tp_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),
    name:String(name||'').trim(),
    shortName:abbrev(s),
    logoUrl:logo,
    badge:logo,
    primaryColor:safeHexColor(k.primary, '#1e40af'),
    secondaryColor:safeHexColor(k.secondary, '#ffffff'),
    manager:managerName(s),
    formation:formationFor(s),
    xi:roster(s).map(p=>({...p})),
    bench:benchRoster(s).map(p=>({...p})),
    savedAt:new Date().toISOString(),
  };
}
function applyTeamPreset(id, side){
  const p=teamPresets.find(x=>x.id===id);
  if(!p) return;
  const s=side==='away'?'away':'home';
  const label=s==='home'?'Home':'Away';
  if(!confirm(`Load "${p.name}" into ${label}?\n\nThis overwrites the current ${label} team name, kit, badge, manager, formation, XI and bench.`)) return;
  const patch=rosterPatch(s, (Array.isArray(p.xi)?p.xi:[]).map(x=>({...x})), (Array.isArray(p.bench)?p.bench:[]).map(x=>({...x})));
  patch.teamNames={[s]:String(p.name||label)};
  patch.abbreviations={[s]:String(p.shortName||'').toUpperCase().slice(0,3)};
  patch.logos={[s]:String(p.logoUrl||p.badge||'')};
  patch.kitColors={[s]:{primary:safeHexColor(p.primaryColor), secondary:safeHexColor(p.secondaryColor,'#ffffff')}};
  patch.manager={[s]:String(p.manager||'')};
  patch.formation={[s]:String(p.formation||'4-3-3')};
  patch.lineupFormation={[s]:String(p.formation||'4-3-3')};
  patch[s]={...(patch[s]||{}),
    name:String(p.name||label),
    abbr:String(p.shortName||'').toUpperCase().slice(0,3),
    logoUrl:String(p.logoUrl||p.badge||''),
    primaryColor:safeHexColor(p.primaryColor),
    secondaryColor:safeHexColor(p.secondaryColor,'#ffffff'),
    manager:String(p.manager||''),
    formation:String(p.formation||'4-3-3'),
  };
  sync.update(patch);
  toast(`${p.name} loaded into ${label}`);
}
function renderTeamPresetList(){
  const presets=loadTeamPresets();
  const sel=$('#team-preset-select');
  if(sel){
    const prev=sel.value;
    sel.innerHTML='<option value="">Select a saved team…</option>'+presets.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    if(presets.some(p=>p.id===prev)) sel.value=prev;
  }
  const status=$('#team-preset-status');
  if(status) status.textContent=`Saving ${lbActiveSide==='away'?'Away':'Home'} team · stored on this browser.`;
  const list=$('#team-preset-list'); if(!list) return;
  if(!presets.length){
    list.innerHTML='<div class="tiny muted">No team presets yet — name the active team above and click Save Team.</div>';
    return;
  }
  list.innerHTML=presets.map(p=>{
    const c1=safeHexColor(p.primaryColor), c2=safeHexColor(p.secondaryColor,'#ffffff');
    return `<div class="team-preset-row">
      <span class="team-preset-swatch" style="background:linear-gradient(135deg,${c1} 50%,${c2} 50%)"></span>
      <div class="team-preset-info"><strong>${esc(p.name)}</strong><small>${esc(p.shortName||'')} · ${esc(p.formation||'4-3-3')} · ${(p.xi||[]).length} XI / ${(p.bench||[]).length} bench${p.manager?` · ${esc(p.manager)}`:''}</small></div>
      <button type="button" class="btn sm" data-preset-load="home" data-preset-id="${esc(p.id)}" title="Load into Home">→ Home</button>
      <button type="button" class="btn sm" data-preset-load="away" data-preset-id="${esc(p.id)}" title="Load into Away">→ Away</button>
      <button type="button" class="btn sm bad" data-preset-del="${esc(p.id)}" title="Delete preset">🗑</button>
    </div>`;
  }).join('');
}
function wireTeamPresets(){
  renderTeamPresetList();
  $('#team-preset-save')?.addEventListener('click',()=>{
    const input=$('#team-preset-new-name'), sel=$('#team-preset-select');
    const selected=teamPresets.find(p=>p.id===sel?.value);
    let name=String(input?.value||'').trim() || (selected?.name||'');
    if(!name){ toast('Enter a preset name first.'); input?.focus(); return; }
    const preset=captureTeamPreset(name, lbActiveSide);
    const idx=teamPresets.findIndex(p=>p.name.toLowerCase()===name.toLowerCase());
    if(idx>=0){
      if(!confirm(`Overwrite saved team preset "${teamPresets[idx].name}"?`)) return;
      preset.id=teamPresets[idx].id;
      teamPresets[idx]=preset;
    } else teamPresets.push(preset);
    if(persistTeamPresets(teamPresets)){
      if(input) input.value='';
      renderTeamPresetList();
      if(sel) sel.value=preset.id;
      toast(`Saved ${preset.name} (${lbActiveSide==='away'?'Away':'Home'})`);
    }
  });
  $('#team-preset-delete')?.addEventListener('click',()=>{
    const id=$('#team-preset-select')?.value;
    if(!id) return;
    const p=teamPresets.find(x=>x.id===id);
    if(!p || !confirm(`Delete team preset "${p.name}"?`)) return;
    persistTeamPresets(teamPresets.filter(x=>x.id!==id));
    renderTeamPresetList();
    toast(`Deleted ${p.name}`);
  });
  $$('[data-load-team-preset]').forEach(btn=>btn.addEventListener('click',()=>{
    const id=$('#team-preset-select')?.value || teamPresets[0]?.id;
    if(!id){ toast('Save or select a team preset first.'); return; }
    applyTeamPreset(id, btn.dataset.loadTeamPreset);
  }));
  $('#team-preset-list')?.addEventListener('click',e=>{
    const load=e.target?.closest?.('[data-preset-load]');
    if(load){ applyTeamPreset(load.dataset.presetId, load.dataset.presetLoad); return; }
    const del=e.target?.closest?.('[data-preset-del]');
    if(del){
      const p=teamPresets.find(x=>x.id===del.dataset.presetDel);
      if(!p || !confirm(`Delete team preset "${p.name}"?`)) return;
      persistTeamPresets(teamPresets.filter(x=>x.id!==p.id));
      renderTeamPresetList();
      toast(`Deleted ${p.name}`);
    }
  });
}

/* ---- Matchday Queue (localStorage + /api/presets mirror) ---- */
const FIXTURE_KEY = 'pitchcast-fixtures-v1';
const MATCH_QUEUE_KEY = 'pitchcast-matchQueue-v1';
let fixtures = [];
function normalizeFixtureRecord(f){
  const o = isObj(f) ? f : {};
  const home = isObj(o.home) ? o.home : {};
  const away = isObj(o.away) ? o.away : {};
  const label = String(o.label || `${home.name||'Home'} vs ${away.name||'Away'}`).trim() || 'Fixture';
  return {
    id: String(o.id || ('fx_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7))),
    label,
    kickoff: String(o.kickoff || o.kickoffTime || '').trim().slice(0, 40),
    venue: String(o.venue || o.matchVenue || home.venue || '').trim().slice(0, 80),
    referee: String(o.referee || o.matchReferee || '').trim().slice(0, 80),
    savedAt: String(o.savedAt || new Date().toISOString()),
    home, away,
  };
}
function loadFixtures(){
  try{
    const raw=localStorage.getItem(MATCH_QUEUE_KEY) || localStorage.getItem(FIXTURE_KEY);
    const parsed=raw?JSON.parse(raw):[];
    fixtures=Array.isArray(parsed)?parsed.filter(f=>f&&typeof f==='object'&&(f.home||f.away)).map(normalizeFixtureRecord):[];
  }catch{ fixtures=[]; }
  return fixtures;
}
function persistFixtures(list){
  fixtures=Array.isArray(list)?list.map(normalizeFixtureRecord):[];
  try{
    const json = JSON.stringify(fixtures);
    localStorage.setItem(FIXTURE_KEY, json);
    localStorage.setItem(MATCH_QUEUE_KEY, json);
    syncActiveTournamentSnapshot({ matchQueue: fixtures });
    syncPresetsToServer({fixtures, matchQueue: fixtures});
    return true;
  }
  catch{ toast('Could not save fixtures — browser storage is full or blocked.'); return false; }
}
function captureFixtureTeam(side){
  const s=side==='away'?'away':'home';
  const k=kit(s), logo=String(state.logos?.[s]||state[s]?.logoUrl||'');
  return {
    name:String(getTeam(s)?.name||state.teamNames?.[s]||(s==='home'?'Home':'Away')),
    shortName:abbrev(s),
    logoUrl:logo,
    badge:logo,
    primaryColor:safeHexColor(k.primary, '#1e40af'),
    secondaryColor:safeHexColor(k.secondary, '#ffffff'),
    kitPattern:patternFor(s),
    manager:managerName(s),
    formation:formationFor(s),
    xi:roster(s).map(p=>({...p})),
    bench:benchRoster(s).map(p=>({...p})),
  };
}
function fixtureTeamMaps(side, t){
  const s=side==='away'?'away':'home';
  const label=s==='home'?'Home':'Away';
  const name=String(t?.name||label);
  const short=String(t?.shortName||'').toUpperCase().slice(0,3);
  const logo=String(t?.logoUrl||t?.badge||'');
  const primary=safeHexColor(t?.primaryColor);
  const secondary=safeHexColor(t?.secondaryColor,'#ffffff');
  const formation=String(t?.formation||'4-3-3');
  const manager=String(t?.manager||'');
  const base=rosterPatch(s, (Array.isArray(t?.xi)?t.xi:[]).map(x=>({...x})), (Array.isArray(t?.bench)?t.bench:[]).map(x=>({...x})));
  return {
    teamNames:{[s]:name},
    abbreviations:{[s]:short},
    logos:{[s]:logo},
    kitColors:{[s]:{primary,secondary}},
    kitPattern:{[s]:KIT_PATTERNS.has(t?.kitPattern)?t.kitPattern:'solid'},
    manager:{[s]:manager},
    formation:{[s]:formation},
    lineupFormation:{[s]:formation},
    lineups:base.lineups,
    bench:base.bench,
    [s]:{...base[s], name, abbr:short, logoUrl:logo, primaryColor:primary, secondaryColor:secondary, manager, formation},
  };
}
function applyFixtureToState(f, {confirmLoad=true}={}){
  const fx = normalizeFixtureRecord(f);
  if(!fx.home && !fx.away) return false;
  if(confirmLoad && !confirm(`Load fixture "${fx.label}"?\n\nThis switches teams and resets score/clock/cards/overlays for the next match. Skin, sponsors, ticker, and SFX stay the same.`)) return false;
  const patch={};
  ['home','away'].forEach(side=>{
    const part=fixtureTeamMaps(side, side==='home'?fx.home:fx.away);
    Object.entries(part).forEach(([k,v])=>{
      if(k==='home'||k==='away') patch[k]=v;
      else patch[k]={...(patch[k]||{}), ...v};
    });
  });
  // Reset match state safely; keep theme/sponsors/ticker/sfx/brand settings untouched.
  const keepScoreboard = state.activeOverlayTriggers?.scoreboard !== false;
  const keepChannelBug = state.activeOverlayTriggers?.channelBug !== false;
  const keepTicker = !!(state.ticker?.visible);
  Object.assign(patch, {
    scores:{home:0,away:0},
    clockSeconds:0, clockSec:0, clockBaseSec:0, clockBaseSeconds:0, clockStartedAt:null, clockRunning:false,
    period:'PRE', stoppageTime:0, addedTime:0,
    redCards:{home:0,away:0},
    stats:{possession:{home:50,away:50},shots:{home:0,away:0},shotsOnTarget:{home:0,away:0},corners:{home:0,away:0},fouls:{home:0,away:0},offsides:{home:0,away:0},yellowCards:{home:0,away:0},redCards:{home:0,away:0},saves:{home:0,away:0}},
    penalties:freshPenalties(),
    eventLog:[],
    activeOverlay:null,
    activeOverlayTriggers:{...(state.activeOverlayTriggers||{}), goal:null, card:null, substitution:null, lowerThird:null, var:null, offside:null, replay:null, liveWipe:null, highlightWipe:null, gridGraphic:null, penalties:null, matchday:null, referee:null, fixtures:null, form:null, standings:null, lineup:false, lineupShowcase:false, stats:false, ...spotlightNullMap(), scoreboard:keepScoreboard, channelBug:keepChannelBug, addedTimeBoard:false},
    activeOverlays:{scoreboard:keepScoreboard,lineup:null,stats:false,lowerThird:null,var:null,eventBanner:null,ticker:keepTicker,liveWipe:null,highlightWipe:null,gridGraphic:null,penalties:null},
  });
  // Optional match meta (venue/referee) carried by fixture queue.
  if(fx.venue || fx.referee){
    patch.activeOverlayTriggers = {
      ...(patch.activeOverlayTriggers||{}),
      matchInfo: { ...(state.activeOverlayTriggers?.matchInfo||{}), venue: fx.venue || state.activeOverlayTriggers?.matchInfo?.venue || '', referee: fx.referee || state.activeOverlayTriggers?.matchInfo?.referee || '' }
    };
  }
  // Keep kickoff label in state.meta if present (non-breaking extra field).
  if(fx.kickoff){
    patch.meta = { ...(isObj(state.meta)?state.meta:{}), kickoff: fx.kickoff, venue: fx.venue || (isObj(state.meta)?state.meta.venue:'') || '' };
  } else if(fx.venue){
    patch.meta = { ...(isObj(state.meta)?state.meta:{}), venue: fx.venue };
  }
  clearTimeout(lineupHideTimer); lineupHideTimer=null;
  clearSpotlightTimersFor();
  stopLineupShowcase();
  sync.update(patch);
  toast(`Loaded: ${fx.label}`);
  return true;
}
function loadFixture(id, opts){
  const f=fixtures.find(x=>x.id===id);
  if(!f) return false;
  return applyFixtureToState(f, {confirmLoad:false, ...(opts||{})});
}
function loadNextFixture(){
  if(!fixtures.length){ toast('No fixtures in Matchday Queue.'); return; }
  const next = fixtures[0];
  if(applyFixtureToState(next, {confirmLoad:false})){
    persistFixtures(fixtures.slice(1));
    renderFixtureList();
  }
}
function renderFixtureList(){
  const count=$('#fixture-count'); if(count) count.textContent=`· ${fixtures.length} queued`;
  const box=$('#fixture-list'); if(!box) return;
  if(!fixtures.length){
    box.innerHTML='<div class="tiny muted">No queued fixtures yet — queue the current match above.</div>';
    return;
  }
  box.innerHTML=fixtures.map((f,i)=>{
    const h=f.home||{}, a=f.away||{};
    const meta = [f.kickoff, f.venue].filter(Boolean).map(esc).join(' · ');
    return `<div class="team-preset-row">
      <span class="team-preset-swatch" style="background:linear-gradient(135deg,${safeHexColor(h.primaryColor)} 50%,${safeHexColor(a.primaryColor)} 50%)"></span>
      <div class="team-preset-info"><strong>${esc(f.label)}</strong><small>${esc(h.shortName||h.name||'Home')} vs ${esc(a.shortName||a.name||'Away')}${meta ? ` · ${meta}` : ''}</small></div>
      <button type="button" class="btn sm" data-fixture-up="${esc(f.id)}" title="Move up"${i===0?' disabled':''}>↑</button>
      <button type="button" class="btn sm" data-fixture-down="${esc(f.id)}" title="Move down"${i===fixtures.length-1?' disabled':''}>↓</button>
      <button type="button" class="btn sm primary" data-fixture-load="${esc(f.id)}">Load</button>
      <button type="button" class="btn sm bad" data-fixture-del="${esc(f.id)}" title="Remove fixture">🗑</button>
    </div>`;
  }).join('');
}
function wireFixtures(){
  loadFixtures();
  renderFixtureList();
  $('#fixture-save')?.addEventListener('click',()=>{
    const input=$('#fixture-new-name');
    const timeInput=$('#fixture-new-time');
    const homeName=getTeam('home')?.name||state.teamNames?.home||'Home';
    const awayName=getTeam('away')?.name||state.teamNames?.away||'Away';
    const label=String(input?.value||'').trim() || `${homeName} vs ${awayName}`;
    const kickoff=String(timeInput?.value||'').trim().slice(0,40);
    const venue=String(state.activeOverlayTriggers?.matchInfo?.venue || state.meta?.venue || $('#match-venue')?.value || '').trim().slice(0,80);
    const referee=String(state.activeOverlayTriggers?.matchInfo?.referee || state.meta?.referee || $('#match-referee')?.value || '').trim().slice(0,80);
    const fixture=normalizeFixtureRecord({ id:'fx_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7), label, kickoff, venue, referee, savedAt:new Date().toISOString(), home:captureFixtureTeam('home'), away:captureFixtureTeam('away') });
    const idx=fixtures.findIndex(f=>f.label.toLowerCase()===label.toLowerCase());
    if(idx>=0){
      if(!confirm(`Overwrite queued fixture "${fixtures[idx].label}"?`)) return;
      fixture.id=fixtures[idx].id;
      fixtures[idx]=fixture;
    } else fixtures.push(fixture);
    if(persistFixtures(fixtures)){
      if(input) input.value='';
      if(timeInput) timeInput.value='';
      renderFixtureList();
      const status=$('#fixture-status'); if(status) status.textContent=`Queued "${label}"`;
      toast(`Queued: ${label}`);
    }
  });
  $('#fixture-load-next')?.addEventListener('click', loadNextFixture);
  $('#fixture-list')?.addEventListener('click',e=>{
    const up=e.target?.closest?.('[data-fixture-up]');
    if(up){
      const i=fixtures.findIndex(x=>x.id===up.dataset.fixtureUp);
      if(i>0){ [fixtures[i-1],fixtures[i]]=[fixtures[i],fixtures[i-1]]; persistFixtures(fixtures); renderFixtureList(); }
      return;
    }
    const down=e.target?.closest?.('[data-fixture-down]');
    if(down){
      const i=fixtures.findIndex(x=>x.id===down.dataset.fixtureDown);
      if(i>=0 && i<fixtures.length-1){ [fixtures[i+1],fixtures[i]]=[fixtures[i],fixtures[i+1]]; persistFixtures(fixtures); renderFixtureList(); }
      return;
    }
    const load=e.target?.closest?.('[data-fixture-load]');
    if(load){ loadFixture(load.dataset.fixtureLoad); return; }
    const del=e.target?.closest?.('[data-fixture-del]');
    if(del){
      const f=fixtures.find(x=>x.id===del.dataset.fixtureDel);
      if(!f || !confirm(`Delete queued fixture "${f.label}"?`)) return;
      persistFixtures(fixtures.filter(x=>x.id!==f.id));
      renderFixtureList();
      toast(`Deleted fixture: ${f.label}`);
    }
  });
}

/* ---- Lower-Third Playlist + Sponsor Rotation ---- */
const LOWER_THIRD_KEY = 'pitchcast-lower-thirds-v1';
let lowerThirdItems = [];
function loadLowerThirdItems(){
  try{
    const raw=localStorage.getItem(LOWER_THIRD_KEY);
    const parsed=raw?JSON.parse(raw):[];
    lowerThirdItems=Array.isArray(parsed)?parsed.filter(x=>x&&typeof x==='object'&&(x.title||x.sub)):[];
  }catch{ lowerThirdItems=[]; }
  return lowerThirdItems;
}
function persistLowerThirdItems(list){
  lowerThirdItems=Array.isArray(list)?list:[];
  try{
    localStorage.setItem(LOWER_THIRD_KEY, JSON.stringify(lowerThirdItems));
    syncActiveTournamentSnapshot({ lowerThirds: lowerThirdItems });
    syncPresetsToServer({lowerThirds:lowerThirdItems});
    return true;
  }
  catch{ toast('Could not save lower thirds — browser storage is full or blocked.'); return false; }
}
function renderLowerThirdPlaylist(){
  const count=$('#lt-playlist-count'); if(count) count.textContent=`· ${lowerThirdItems.length} saved`;
  const box=$('#lt-playlist-list'); if(!box) return;
  if(!lowerThirdItems.length){
    box.innerHTML='<div class="tiny muted">No saved lower thirds yet — add a title and subtitle above.</div>';
    return;
  }
  box.innerHTML=lowerThirdItems.map(item=>`<div class="team-preset-row">
    <span class="team-preset-swatch" style="background:linear-gradient(135deg,rgba(76,201,255,.45),rgba(76,201,255,.12))"></span>
    <div class="team-preset-info"><strong>${esc(item.title||'Lower third')}</strong><small>${esc(item.sub||'')}${item.tag?` · ${esc(item.tag)}`:''}</small></div>
    <button type="button" class="btn sm primary" data-lt-load="${esc(item.id)}">Load</button>
    <button type="button" class="btn sm bad" data-lt-del="${esc(item.id)}" title="Delete lower third">🗑</button>
  </div>`).join('');
}
function triggerLowerThirdItem(id){
  const item=lowerThirdItems.find(x=>x.id===id);
  if(!item) return;
  const set=(sel,v)=>{ const el=$(sel); if(el) el.value=v; };
  set('#lt-playlist-title',item.title||'');
  set('#lt-playlist-sub',item.sub||'');
  set('#lt-playlist-tag',item.tag||'');
  sync.trigger({type:'lowerThird',overlay:'lowerThird',tag:String(item.tag||'MATCHDAY'),title:String(item.title||''),sub:String(item.sub||''),duration:7000});
  toast(`Lower third loaded: ${item.title||item.sub}`);
}
function wireLowerThirdPlaylist(){
  loadLowerThirdItems();
  renderLowerThirdPlaylist();
  $('#lt-playlist-add')?.addEventListener('click',()=>{
    const title=String($('#lt-playlist-title')?.value||'').trim();
    const sub=String($('#lt-playlist-sub')?.value||'').trim();
    const tag=String($('#lt-playlist-tag')?.value||'').trim();
    if(!title && !sub){ toast('Add a title or subtitle first.'); return; }
    const item={id:'lt_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7), title, sub, tag, savedAt:new Date().toISOString()};
    const key=x=>`${x.title||''}|${x.sub||''}`.toLowerCase();
    const idx=lowerThirdItems.findIndex(x=>key(x)===key(item));
    if(idx>=0){
      if(!confirm(`Overwrite saved lower third "${lowerThirdItems[idx].title||lowerThirdItems[idx].sub}"?`)) return;
      item.id=lowerThirdItems[idx].id;
      lowerThirdItems[idx]=item;
    } else lowerThirdItems.push(item);
    if(persistLowerThirdItems(lowerThirdItems)){
      renderLowerThirdPlaylist();
      const status=$('#lt-playlist-status'); if(status) status.textContent=`Saved "${title||sub}"`;
      toast(`Saved lower third: ${title||sub}`);
    }
  });
  $('#lt-playlist-list')?.addEventListener('click',e=>{
    const load=e.target?.closest?.('[data-lt-load]');
    if(load){ triggerLowerThirdItem(load.dataset.ltLoad); return; }
    const del=e.target?.closest?.('[data-lt-del]');
    if(del){
      const item=lowerThirdItems.find(x=>x.id===del.dataset.ltDel);
      if(!item || !confirm(`Delete lower third "${item.title||item.sub}"?`)) return;
      persistLowerThirdItems(lowerThirdItems.filter(x=>x.id!==item.id));
      renderLowerThirdPlaylist();
      toast(`Deleted lower third: ${item.title||item.sub}`);
    }
  });
}

const SPONSOR_ROTATION_KEY = 'pitchcast-sponsor-rotation-v1';
let sponsorRotateTimer = null;
let sponsorRotationList = [];
let sponsorRotateIndex = 0;
function sponsorRotationUrls(){
  const out=[];
  const add=u=>{ const s=String(u||'').trim(); if(s && !out.includes(s)) out.push(s); };
  assetLibrary.forEach(a=>add(assetUrlOf(a)));
  add(state.assetsConfig?.sponsorBugUrl);
  add(sponsorBugConfig().url);
  add(state.assetsConfig?.channelLogoUrl);
  add(state.eventAssets?.competitionLogo);
  return out;
}
function renderSponsorRotationStatus(){
  const el=$('#sponsor-rotation-status'); if(!el) return;
  const live=sponsorRotationUrls();
  const on=!!$('#sponsor-rotation-toggle')?.checked;
  const secs=Number($('#sponsor-rotation-interval')?.value)||30;
  el.textContent=on
    ? `Rotating ${sponsorRotationList.length} URL${sponsorRotationList.length===1?'':'s'} every ${secs}s · ${live.length} uploaded/assigned available`
    : `Off · ${live.length} sponsor / channel URL${live.length===1?'':'s'} available.`;
}
function applySponsorRotationUrl(url){
  const sb=sponsorBugConfig();
  sync.update({
    eventAssets:{sponsorBug:{url, visible:true}},
    assetsConfig:{sponsorBugUrl:url, sponsorVisible:true,
      sponsorPosition:sb.position||state.assetsConfig?.sponsorPosition||'top-right',
      sponsorScale:sb.scale||state.assetsConfig?.sponsorScale||100},
  });
}
function stopSponsorRotation(){
  if(sponsorRotateTimer){ clearInterval(sponsorRotateTimer); sponsorRotateTimer=null; }
}
function startSponsorRotation(applyNow=true){
  stopSponsorRotation();
  sponsorRotationList=sponsorRotationUrls();
  const on=!!$('#sponsor-rotation-toggle')?.checked;
  const secs=Math.max(5,Number($('#sponsor-rotation-interval')?.value)||30);
  if(on && sponsorRotationList.length>1){
    const current=sponsorBugConfig().url;
    const idx=sponsorRotationList.indexOf(current);
    sponsorRotateIndex=idx>=0?idx:0;
    if(applyNow && !current) applySponsorRotationUrl(sponsorRotationList[sponsorRotateIndex]);
    sponsorRotateTimer=setInterval(()=>{
      if(sponsorRotationList.length<2){ stopSponsorRotation(); renderSponsorRotationStatus(); return; }
      sponsorRotateIndex=(sponsorRotateIndex+1)%sponsorRotationList.length;
      applySponsorRotationUrl(sponsorRotationList[sponsorRotateIndex]);
      renderSponsorRotationStatus();
    }, secs*1000);
  }
  renderSponsorRotationStatus();
}
function saveSponsorRotationPrefs(){
  try{
    localStorage.setItem(SPONSOR_ROTATION_KEY, JSON.stringify({
      enabled:!!$('#sponsor-rotation-toggle')?.checked,
      interval:Number($('#sponsor-rotation-interval')?.value)||30,
    }));
  }catch{}
}
function wireSponsorRotation(){
  const toggle=$('#sponsor-rotation-toggle'), interval=$('#sponsor-rotation-interval');
  try{
    const prefs=JSON.parse(localStorage.getItem(SPONSOR_ROTATION_KEY)||'{}');
    if(toggle) toggle.checked=!!prefs.enabled;
    if(interval && [15,30,60].includes(Number(prefs.interval))) interval.value=String(prefs.interval);
  }catch{}
  toggle?.addEventListener('change',()=>{ saveSponsorRotationPrefs(); startSponsorRotation(); });
  interval?.addEventListener('change',()=>{ saveSponsorRotationPrefs(); startSponsorRotation(); });
  startSponsorRotation(false);
}

/* ---- Sponsor Logo Rotation (scorebug/ticker badge) ---- */
const SPONSORS_KEY = 'pitchcast-sponsors-v1';
function readSponsorsCfg(){
  const s = isObj(state.sponsors) ? state.sponsors : {};
  const items = Array.isArray(s.items) ? s.items.map((it,i)=>{
    const o=isObj(it)?it:{};
    const src=String(o.src||o.url||'').trim();
    if(!src) return null;
    return { id:String(o.id||`sp_${Date.now()}_${i}`), name:String(o.name||'').trim().slice(0,40), src };
  }).filter(Boolean) : [];
  const position = s.position === 'ticker' ? 'ticker' : 'scorebug';
  const intervalSec = Math.max(10, Math.min(120, Math.round(Number(s.intervalSec)||30)));
  return { enabled: !!s.enabled, position, intervalSec, items };
}
function saveSponsorsLocal(cfg){
  try{ localStorage.setItem(SPONSORS_KEY, JSON.stringify(cfg)); }catch{}
}
function loadSponsorsLocal(){
  try{
    const raw = localStorage.getItem(SPONSORS_KEY);
    if(!raw) return null;
    const p = JSON.parse(raw);
    return isObj(p) ? p : null;
  }catch{ return null; }
}
function commitSponsors(patch){
  const cur = readSponsorsCfg();
  const next = { ...cur, ...(isObj(patch)?patch:{}) };
  next.position = next.position === 'ticker' ? 'ticker' : 'scorebug';
  next.intervalSec = Math.max(10, Math.min(120, Math.round(Number(next.intervalSec)||30)));
  next.items = Array.isArray(next.items) ? next.items.slice(0,12).map((it,i)=>{
    const o=isObj(it)?it:{};
    const src=String(o.src||o.url||'').trim();
    if(!src) return null;
    return { id:String(o.id||`sp_${Date.now()}_${i}`), name:String(o.name||'').trim().slice(0,40), src };
  }).filter(Boolean) : [];
  saveSponsorsLocal(next);
  sync.update({ sponsors: next });
  syncActiveTournamentSnapshot({ sponsors: next });
  syncPresetsToServer({ sponsors: next });
  renderSponsorsUI();
}
function renderSponsorsUI(){
  const cfg = readSponsorsCfg();
  const en = $('#sponsors-enabled'); if(en && document.activeElement !== en) en.checked = !!cfg.enabled;
  const pos = $('#sponsors-position'); if(pos && document.activeElement !== pos) pos.value = cfg.position;
  const iv = $('#sponsors-interval'); if(iv && document.activeElement !== iv) iv.value = String(cfg.intervalSec);
  const st = $('#sponsors-status');
  if(st) st.textContent = cfg.items.length
    ? `${cfg.enabled ? 'Enabled' : 'Disabled'} · ${cfg.position === 'ticker' ? 'Match Ticker' : 'Scorebug Corner'} · every ${cfg.intervalSec}s · ${cfg.items.length} logo${cfg.items.length===1?'':'s'}`
    : 'No sponsor logos configured yet.';
  const list = $('#sponsors-list');
  if(!list) return;
  if(!cfg.items.length){
    list.innerHTML = '<div class="tiny muted">No sponsor logos yet. Add a local upload or image URL.</div>';
    return;
  }
  list.innerHTML = cfg.items.map(item => `
    <div class="asset-item" style="align-items:center">
      <span class="asset-thumb">${item.src ? `<img src="${esc(item.src)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}</span>
      <div class="asset-meta">
        <div class="asset-name">${esc(item.name || 'Sponsor logo')}</div>
        <div class="asset-sub">${item.src.startsWith('data:') ? 'Local upload (data URL)' : esc(item.src)}</div>
      </div>
      <div class="asset-actions">
        <button class="btn sm danger" type="button" data-sponsor-del="${esc(item.id)}">Delete</button>
      </div>
    </div>`).join('');
}
function wireSponsorLogoRotation(){
  const local = loadSponsorsLocal();
  // Seed state from localStorage if state has no sponsors yet (first run / fresh browser).
  const cur = readSponsorsCfg();
  if(local && (!cur.items || cur.items.length === 0) && Array.isArray(local.items) && local.items.length){
    const seeded = {
      enabled: !!local.enabled,
      position: local.position === 'ticker' ? 'ticker' : 'scorebug',
      intervalSec: Math.max(10, Math.min(120, Math.round(Number(local.intervalSec)||30))),
      items: local.items.map((it,i)=>{ const o=isObj(it)?it:{}; const src=String(o.src||o.url||'').trim(); if(!src) return null; return {id:String(o.id||`sp_${i+1}`), name:String(o.name||'').trim().slice(0,40), src}; }).filter(Boolean)
    };
    if(seeded.items.length) { saveSponsorsLocal(seeded); sync.update({ sponsors: seeded }); }
  } else {
    // Keep local mirror in sync with state.
    saveSponsorsLocal(cur);
  }

  $('#sponsors-enabled')?.addEventListener('change', e => commitSponsors({ enabled: !!e.target.checked }));
  $('#sponsors-position')?.addEventListener('change', e => commitSponsors({ position: e.target.value === 'ticker' ? 'ticker' : 'scorebug' }));
  $('#sponsors-interval')?.addEventListener('change', e => {
    const v = Math.max(10, Math.min(120, Math.round(Number(e.target.value)||30)));
    e.target.value = String(v);
    commitSponsors({ intervalSec: v });
  });

  $('#sponsors-add-url')?.addEventListener('click', ()=>{
    const input = $('#sponsors-url');
    const nameEl = $('#sponsors-name');
    const url = String(input?.value||'').trim();
    if(!url){ toast('Enter an image URL first.'); return; }
    const name = String(nameEl?.value||'').trim().slice(0,40);
    const cfg = readSponsorsCfg();
    cfg.items.push({ id:`sp_${Date.now()}_${Math.random().toString(36).slice(2,7)}`, name, src:url });
    commitSponsors({ items: cfg.items });
    if(input) input.value='';
    if(nameEl) nameEl.value='';
    toast('Sponsor logo added.');
  });

  $('#sponsors-add-file')?.addEventListener('click', async ()=>{
    const fileInput = $('#sponsors-file');
    const nameEl = $('#sponsors-name');
    const file = fileInput?.files?.[0];
    if(!file){ toast('Choose a local image file first.'); return; }
    if(!/^image\//i.test(file.type)){ toast('Please select an image file.'); return; }
    if(file.size > 1.5 * 1024 * 1024){ toast('Image is too large (max 1.5 MB for local sponsor logos).'); return; }
    const name = String(nameEl?.value||'').trim().slice(0,40) || file.name.replace(/\.[^.]+$/,'').slice(0,40);
    const dataUrl = await new Promise((resolve, reject)=>{
      const r = new FileReader();
      r.onload = ()=>resolve(String(r.result||''));
      r.onerror = ()=>reject(new Error('read failed'));
      r.readAsDataURL(file);
    }).catch(()=>null);
    if(!dataUrl){ toast('Could not read that image file.'); return; }
    const cfg = readSponsorsCfg();
    cfg.items.push({ id:`sp_${Date.now()}_${Math.random().toString(36).slice(2,7)}`, name, src:dataUrl });
    commitSponsors({ items: cfg.items });
    if(fileInput) fileInput.value='';
    if(nameEl) nameEl.value='';
    toast('Sponsor logo uploaded.');
  });

  $('#sponsors-list')?.addEventListener('click', (e)=>{
    const btn = e.target?.closest?.('[data-sponsor-del]');
    if(!btn) return;
    const id = btn.dataset.sponsorDel;
    const cfg = readSponsorsCfg();
    const next = cfg.items.filter(it=>it.id !== id);
    if(next.length === cfg.items.length) return;
    commitSponsors({ items: next });
  });

  renderSponsorsUI();
}

/* ---- One-Click Full-Time Match Report Export ---- */
const REPORT_STAT_LABELS = [
  ['possession','Possession'], ['shots','Shots'], ['shotsOnTarget','Shots on target'],
  ['corners','Corners'], ['fouls','Fouls'], ['offsides','Offsides'],
  ['yellowCards','Yellow cards'], ['redCards','Red cards'], ['saves','Saves'],
];
function reportTeamNames(){
  return {
    home:String(getTeam('home')?.name||state.teamNames?.home||'Home'),
    away:String(getTeam('away')?.name||state.teamNames?.away||'Away'),
  };
}
function reportDateLabel(){
  try{ return new Date().toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}); }
  catch{ return new Date().toISOString(); }
}
function reportFileStem(){
  const n=reportTeamNames();
  const slug=s=>`${s||'team'}`.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'team';
  return `pitchcast-report-${slug(n.home)}-vs-${slug(n.away)}`;
}
function buildMatchReportTxt(){
  const names=reportTeamNames();
  const hs=Number(state.scores?.home??0), as=Number(state.scores?.away??0);
  const events=[...(Array.isArray(state.eventLog)?state.eventLog:[])].reverse();
  const byType=types=>events.filter(e=>types.includes(e.type));
  const sideName=e=>e.side==='away'?names.away:names.home;
  const fmtEvent=e=>`  ${String(e.minute||'—').padEnd(6)} ${e.player?.name||'—'}${e.player?.num?` (#${e.player.num})`:''} — ${sideName(e)}${e.detail?` · ${e.detail}`:''}`;
  const lines=[
    'PITCHCAST PRO — FULL-TIME MATCH REPORT',
    '='.repeat(48),
    `Date: ${reportDateLabel()}`,
    `${names.home} (${abbrev('home')})  ${hs} - ${as}  (${abbrev('away')}) ${names.away}`,
    `Period: ${state.period||'—'}  |  Clock: ${fmtClock(state.clockSeconds||0)}`,
  ];
  if(state.bcVenue||state.venue) lines.push(`Venue: ${state.bcVenue||state.venue}`);
  if(state.bcCompetition||state.competition) lines.push(`Competition: ${state.bcCompetition||state.competition}`);
  lines.push('', 'SCORERS');
  const goals=byType(['goal']);
  lines.push(goals.length?goals.map(fmtEvent).join('\n'):'  None recorded');
  lines.push('', 'CARDS');
  const cards=byType(['yellow','red','doubleYellow']);
  lines.push(cards.length?cards.map(e=>`  ${String(e.minute||'—').padEnd(6)} ${e.type==='yellow'?'🟨':'🟥'} ${e.player?.name||'—'} — ${sideName(e)}${e.detail?` · ${e.detail}`:''}`).join('\n'):'  None recorded');
  lines.push('', 'SUBSTITUTIONS');
  const subs=byType(['sub']);
  lines.push(subs.length?subs.map(fmtEvent).join('\n'):'  None recorded');
  lines.push('', 'KEY STATS (Home - Away)');
  REPORT_STAT_LABELS.forEach(([key,label])=>{
    const h=state.stats?.[key]?.home??0, a=state.stats?.[key]?.away??0;
    lines.push(`  ${label.padEnd(18)} ${h} - ${a}`);
  });
  lines.push('', 'Generated by PitchCast Pro');
  return lines.join('\n');
}
function buildMatchReportJson(){
  const names=reportTeamNames();
  const teamObj=s=>({
    name:names[s], shortName:abbrev(s), logoUrl:String(state.logos?.[s]||state[s]?.logoUrl||''),
    primaryColor:safeHexColor(kit(s).primary), secondaryColor:safeHexColor(kit(s).secondary,'#ffffff'),
    manager:managerName(s), formation:formationFor(s),
  });
  return {
    generatedAt:new Date().toISOString(),
    reportDate:reportDateLabel(),
    teams:{home:teamObj('home'), away:teamObj('away')},
    scores:{home:Number(state.scores?.home??0), away:Number(state.scores?.away??0)},
    period:state.period||'', clockSeconds:Number(state.clockSeconds||0),
    eventLog:Array.isArray(state.eventLog)?state.eventLog:[],
    stats:state.stats||{},
    penalties:state.penalties||null,
    lineups:{home:roster('home'), away:roster('away')},
    bench:{home:benchRoster('home'), away:benchRoster('away')},
  };
}
function loadBadgeImage(url){
  return new Promise(resolve=>{
    const src=String(url||'');
    if(!src){ resolve(null); return; }
    const img=new Image();
    if(/^https?:\/\//i.test(src) && !src.startsWith(location.origin)) img.crossOrigin='anonymous';
    img.referrerPolicy='no-referrer';
    let done=false;
    const finish=v=>{ if(!done){ done=true; resolve(v); } };
    img.onload=()=>finish(img);
    img.onerror=()=>finish(null);
    img.src=src;
    setTimeout(()=>finish(null), 2500);
  });
}
function fitBadge(ctx,img,x,y,size,label,color){
  ctx.save();
  ctx.fillStyle='rgba(255,255,255,.08)';
  ctx.strokeStyle='rgba(255,255,255,.25)';
  ctx.lineWidth=2;
  ctx.fillRect(x,y,size,size); ctx.strokeRect(x,y,size,size);
  if(img){
    const scale=Math.min(size/img.naturalWidth, size/img.naturalHeight);
    const w=img.naturalWidth*scale, h=img.naturalHeight*scale;
    ctx.drawImage(img,x+(size-w)/2,y+(size-h)/2,w,h);
  } else {
    ctx.fillStyle=color||'#bdeaff';
    ctx.font='900 28px ui-sans-serif,system-ui,sans-serif';
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(String(label||'?').slice(0,3), x+size/2, y+size/2);
  }
  ctx.restore();
}
async function renderMatchReportPng(){
  const W=1200,H=675;
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d');
  const names=reportTeamNames();
  const hs=Number(state.scores?.home??0), as=Number(state.scores?.away??0);
  const [badgeH,badgeA]=await Promise.all([
    loadBadgeImage(state.logos?.home||state.home?.logoUrl),
    loadBadgeImage(state.logos?.away||state.away?.logoUrl),
  ]);
  const bg=ctx.createLinearGradient(0,0,W,H);
  bg.addColorStop(0,'#0a1020'); bg.addColorStop(1,'#162544');
  ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#4cc9ff'; ctx.fillRect(0,0,W,6);
  ctx.fillStyle='#bdeaff'; ctx.font='900 22px ui-sans-serif,system-ui,sans-serif'; ctx.textAlign='left'; ctx.textBaseline='alphabetic';
  ctx.fillText('FULL-TIME MATCH REPORT', 56, 56);
  ctx.fillStyle='#9bb6d6'; ctx.font='500 15px ui-sans-serif,system-ui,sans-serif'; ctx.textAlign='right';
  ctx.fillText(reportDateLabel(), W-56, 56);

  ctx.fillStyle='rgba(255,255,255,.05)'; ctx.fillRect(56,86,W-112,190);
  ctx.strokeStyle='rgba(255,255,255,.14)'; ctx.lineWidth=1; ctx.strokeRect(56,86,W-112,190);
  fitBadge(ctx,badgeH,108,145,78,abbrev('home'),safeHexColor(kit('home').primary,'#bdeaff'));
  fitBadge(ctx,badgeA,W-186,145,78,abbrev('away'),safeHexColor(kit('away').primary,'#bdeaff'));
  ctx.textAlign='left'; ctx.fillStyle='#f8fafc'; ctx.font='800 30px ui-sans-serif,system-ui,sans-serif';
  ctx.fillText(names.home.slice(0,22), 210, 178);
  ctx.textAlign='right'; ctx.fillText(names.away.slice(0,22), W-210, 178);
  ctx.textAlign='center'; ctx.fillStyle='#9bb6d6'; ctx.font='700 14px ui-sans-serif,system-ui,sans-serif';
  ctx.fillText(abbrev('home'), 210, 204); ctx.fillText(abbrev('away'), W-210, 204);
  ctx.fillStyle='#ffffff'; ctx.font='900 76px ui-sans-serif,system-ui,sans-serif';
  ctx.fillText(`${hs}  -  ${as}`, W/2, 205);
  ctx.fillStyle='#ffcf5a'; ctx.font='800 15px ui-sans-serif,system-ui,sans-serif';
  ctx.fillText(`FULL TIME · ${state.period||'FT'}`, W/2, 244);

  const goals=[...(Array.isArray(state.eventLog)?state.eventLog:[])].reverse().filter(e=>e.type==='goal');
  const drawScorers=(side,x)=>{
    ctx.textAlign='left'; ctx.fillStyle='#4cc9ff'; ctx.font='800 14px ui-sans-serif,system-ui,sans-serif';
    ctx.fillText(`${side==='home'?names.home:names.away} — SCORERS`, x, 318);
    ctx.fillStyle='#e2e8f0'; ctx.font='500 15px ui-sans-serif,system-ui,sans-serif';
    const list=goals.filter(e=>e.side===side).slice(0,6);
    if(!list.length){ ctx.fillStyle='#8fa5c4'; ctx.fillText('No goals', x, 344); return; }
    list.forEach((e,i)=>ctx.fillText(`${e.minute||"'"}'  ${e.player?.name||'—'}`, x, 344+i*24));
  };
  drawScorers('home',56); drawScorers('away',W/2+16);

  ctx.fillStyle='rgba(255,255,255,.05)'; ctx.fillRect(56,500,W-112,132);
  ctx.strokeStyle='rgba(255,255,255,.14)'; ctx.strokeRect(56,500,W-112,132);
  ctx.fillStyle='#bdeaff'; ctx.font='800 14px ui-sans-serif,system-ui,sans-serif'; ctx.textAlign='left';
  ctx.fillText('KEY STATS', 76, 525);
  REPORT_STAT_LABELS.slice(0,6).forEach(([key,label],i)=>{
    const h=Number(state.stats?.[key]?.home??0), a=Number(state.stats?.[key]?.away??0);
    const col=i<3?0:1, row=i%3;
    const x=76+col*540, y=552+row*26;
    ctx.textAlign='left'; ctx.fillStyle='#9bb6d6'; ctx.font='500 14px ui-sans-serif,system-ui,sans-serif';
    ctx.fillText(label, x, y);
    ctx.textAlign='right'; ctx.fillStyle='#f8fafc'; ctx.font='800 14px ui-sans-serif,system-ui,sans-serif';
    ctx.fillText(`${h}  -  ${a}`, x+480, y);
  });
  ctx.textAlign='right'; ctx.fillStyle='#64748b'; ctx.font='600 12px ui-sans-serif,system-ui,sans-serif';
  ctx.fillText('PitchCast Pro', W-56, H-20);
  return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
}
function wrapUpMatch(){
  const names=reportTeamNames();
  const hs=Math.max(0,Math.floor(Number(state.scores?.home)||0));
  const as=Math.max(0,Math.floor(Number(state.scores?.away)||0));
  const autoStandings = $('#wrap-up-auto-standings')?.checked !== false;
  const hRow = findStandingsRow(standingsRows(), names.home, abbrev('home'));
  const aRow = findStandingsRow(standingsRows(), names.away, abbrev('away'));
  const missingNote = autoStandings && (!hRow || !aRow)
    ? `\n\nMissing team(s) will be added to standings automatically: ${[!hRow?names.home:null,!aRow?names.away:null].filter(Boolean).join(', ')}.`
    : '';
  const standingsNote = autoStandings
    ? `\n\nStandings will be updated automatically (P/GF/GA/GD/W/D/L/Pts + auto-sort).${missingNote}`
    : '\n\nStandings will NOT be updated automatically.';
  if(!confirm(`Wrap up ${names.home} ${hs} - ${as} ${names.away}?\n\nThis stops the clock, sets the period to FT${autoStandings ? ', applies the result to the standings' : ''}, and opens the Full-Time Match Report.${standingsNote}`)) return;
  const elapsed=state.clockRunning && state.clockStartedAt ? Math.max(0,Math.floor((Date.now()-Number(state.clockStartedAt))/1000)) : 0;
  const frozen=Math.max(0,(Number(state.clockBaseSec ?? state.clockBaseSeconds)||0)+elapsed || Number(state.clockSec ?? state.clockSeconds)||0);
  sync.update({
    clockRunning:false,
    clockStartedAt:null,
    clockBaseSec:frozen,
    clockBaseSeconds:frozen,
    clockSec:frozen,
    clockSeconds:frozen,
    period:'FT',
  });
  if(autoStandings){
    const res = applyResultToStandings({source:'wrap-up'});
    if(res && res.applied===false && res.reason==='duplicate'){
      // Keep wrap-up flow moving (report still opens), but the guard toast/status already explained it.
    }
  } else {
    const status=$('#standings-apply-status');
    if(status) status.textContent='Wrap up complete. Standings were not changed (auto-update was off).';
  }
  openMatchReportModal();
}

/* ---- Pre-Match "Starting Soon" Countdown ---- */
function startingSoonMinutes(){
  const raw = Number($('#prematch-countdown-mins')?.value);
  const mins = Number.isFinite(raw) && raw > 0 ? raw : 5;
  return Math.max(1, Math.min(120, mins));
}
function showStartingSoonSlate(){
  const mins = startingSoonMinutes();
  const input = $('#prematch-countdown-mins');
  if(input) input.value = String(mins);
  const targetTs = Date.now() + mins * 60000;
  const competition = bcVal('bc-competition')
    || state.eventAssets?.competitionName
    || ({ pl:'PREMIER LEAGUE', laliga:'LALIGA EA SPORTS', ucl:'CHAMPIONS LEAGUE', custom:'LIVE BROADCAST' }[String(state.activeTheme||'pl')])
    || 'LIVE MATCH';
  const venue = bcVal('bc-venue') || state.meta?.venue || state.activeOverlayTriggers?.matchInfo?.venue || 'STADIUM';
  sync.update({
    activeOverlayTriggers: {
      ...(state.activeOverlayTriggers || {}),
      startingSoon: { active: true, targetTs, label: 'KICK-OFF IN', competition, venue },
    },
  });
  toast(`Starting Soon slate live — ${mins} min to kick-off`);
}
function hideStartingSoonSlate(){
  sync.update({ activeOverlayTriggers: { startingSoon: null } });
  toast('Starting Soon slate hidden');
}

/* ---- Show Graphics: pre/post show mode + talking points + up next ---- */
function updateShowMode(patch){
  const cur = isObj(state.showMode) ? state.showMode : { active: 'off', subtitle: '' };
  const nextActive = ['off', 'pre', 'post'].includes(patch.active ?? cur.active) ? (patch.active ?? cur.active) : 'off';
  const nextSubtitle = String(patch.subtitle ?? cur.subtitle ?? '').slice(0, 60);
  sync.update({ showMode: { active: nextActive, subtitle: nextSubtitle } });
}
function showTalkingPointsStrip(){
  const raw = String($('#show-points-input')?.value || '');
  const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 3);
  if(!lines.length){ toast('Add at least one talking point first.'); return; }
  sync.update({ activeOverlayTriggers: { ...(state.activeOverlayTriggers || {}), showPoints: { active: true, lines, title: 'TALKING POINTS', hold: true } } });
  toast('Talking Points strip live on OBS');
}
function showUpNextTeaser(){
  loadFixtures();
  const fx = Array.isArray(fixtures) && fixtures.length ? fixtures[0] : null;
  if(!fx){ toast('No fixtures queued — add one in Matchday Queue first.'); return; }
  const home = String(fx.home?.name || 'Home').trim();
  const away = String(fx.away?.name || 'Away').trim();
  const kickoff = String(fx.kickoff || '').trim();
  sync.update({ activeOverlayTriggers: { ...(state.activeOverlayTriggers || {}), upNext: { active: true, kickoff, home, away, label: 'UP NEXT', hold: true } } });
  const status = $('#show-up-next-status');
  if(status) status.textContent = `On air: ${home} vs ${away}${kickoff ? ` · ${kickoff}` : ''}`;
  toast(`Up Next card live: ${home} vs ${away}`);
}

/* ---- Post-Match Full-Time Wrap auto-sequence ---- */
const FULL_TIME_WRAP_INTERVAL_MS = 8000;
let fullTimeWrapActive = false;
let fullTimeWrapStep = 0;
let fullTimeWrapTimer = null;
let fullTimeWrapToken = 0;
function updateFullTimeWrapUi(){
  const btn = $('#full-time-wrap-btn');
  if(btn){
    btn.textContent = fullTimeWrapActive ? '⏹ Stop Wrap' : '🎬 Start Wrap';
    btn.classList.toggle('bad', fullTimeWrapActive);
    btn.classList.toggle('primary', !fullTimeWrapActive);
  }
  const st = $('#full-time-wrap-status');
  if(st) st.textContent = fullTimeWrapActive ? `Full-Time Wrap ${fullTimeWrapStep + 1}/4` : '';
}
function cancelFullTimeWrapTimer(){
  fullTimeWrapToken++;
  clearTimeout(fullTimeWrapTimer);
  fullTimeWrapTimer = null;
  fullTimeWrapActive = false;
  fullTimeWrapStep = 0;
  updateFullTimeWrapUi();
}
function startFullTimeWrap(){
  cancelFullTimeWrapTimer();
  const token = fullTimeWrapToken;
  fullTimeWrapActive = true;
  fullTimeWrapStep = 0;
  updateFullTimeWrapUi();
  toast('Full-Time Wrap started');
  runFullTimeWrapStep(0, token);
}
function runFullTimeWrapStep(step, token){
  if(token !== fullTimeWrapToken || !fullTimeWrapActive) return;
  fullTimeWrapStep = step;
  updateFullTimeWrapUi();
  if(step === 0){
    clearSpotlightTimersFor(SPOTLIGHT_OVERLAY_KEYS);
    sync.update({
      activeOverlayTriggers: { stats: true, lowerThird: null, ...spotlightNullMap() },
      activeOverlays: { stats: true, lowerThird: null },
    });
  } else if(step === 1){
    const an = PC.normalizeAnalytics(state.analytics);
    showSpotlightTrigger('xgSummary', { minute: minuteNow(), home: an.xgSummary.home, away: an.xgSummary.away }, { autoHide: false, exclusive: SPOTLIGHT_OVERLAY_KEYS });
  } else if(step === 2){
    const an = PC.normalizeAnalytics(state.analytics);
    showSpotlightTrigger('topPerformers', { minute: minuteNow(), mode: an.motm.mode, manualKeys: an.motm.manualKeys }, { autoHide: false, exclusive: SPOTLIGHT_OVERLAY_KEYS });
  } else if(step === 3){
    const names = reportTeamNames();
    const payload = {
      type: 'lowerThird', overlay: 'lowerThird', variant: 'full-time',
      tag: 'FULL-TIME', title: 'FULL-TIME', sub: `${names.home} vs ${names.away}`,
      hold: true, duration: 0,
    };
    state.activeOverlayTriggers = { ...(state.activeOverlayTriggers || {}), lowerThird: payload };
    state.activeOverlays = { ...(state.activeOverlays || {}), lowerThird: payload };
    sync.trigger(payload);
    cancelFullTimeWrapTimer();
    toast('Full-Time Wrap complete');
    return;
  }
  fullTimeWrapTimer = setTimeout(() => runFullTimeWrapStep(step + 1, token), FULL_TIME_WRAP_INTERVAL_MS);
}
function stopFullTimeWrap(){
  const was = fullTimeWrapActive;
  cancelFullTimeWrapTimer();
  clearSpotlightTimersFor(SPOTLIGHT_OVERLAY_KEYS);
  sync.update({
    activeOverlayTriggers: { stats: false, ...spotlightNullMap(), lowerThird: null },
    activeOverlays: { stats: false, lowerThird: null },
  });
  if(was) toast('Full-Time Wrap stopped');
}
function openMatchReportModal(){
  const txt=buildMatchReportTxt();
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop report-modal';
  overlay.innerHTML=`<div class="modal roster-modal">
    <div class="modal-head"><h2>📄 Full-Time Match Report</h2><button class="btn icon" id="mr-close">×</button></div>
    <div class="row wrap" style="gap:6px;margin-bottom:10px">
      <button class="btn sm primary" data-report-act="copy">📋 Copy TXT</button>
      <button class="btn sm" data-report-act="txt">⬇ Download .txt</button>
      <button class="btn sm" data-report-act="json">⬇ Download .json</button>
      <button class="btn sm" data-report-act="png">🖼 Download .png</button>
      <span class="tiny muted" id="mr-status">TXT preview — edit-free snapshot of the current match.</span>
    </div>
    <textarea class="report-text-area" id="mr-text" readonly>${esc(txt)}</textarea>
  </div>`;
  document.body.appendChild(overlay);
  const close=()=>overlay.remove();
  const status=$('#mr-status',overlay);
  $('#mr-close',overlay).onclick=close;
  overlay.onclick=(e)=>{ if(e.target===overlay) close(); };
  overlay.addEventListener('click',async e=>{
    const btn=e.target?.closest?.('[data-report-act]'); if(!btn) return;
    const act=btn.dataset.reportAct, stem=reportFileStem();
    if(act==='copy'){
      const ok=await copyTextToClipboard($('#mr-text',overlay)?.value||txt);
      if(status) status.textContent=ok?'Copied TXT summary to clipboard.':'Copy failed — select the text manually.';
      toast(ok?'Match report copied':'Could not copy report');
    } else if(act==='txt'){
      downloadTextFile(`${stem}.txt`, $('#mr-text',overlay)?.value||txt);
      toast('Match report .txt downloaded');
    } else if(act==='json'){
      downloadTextFile(`${stem}.json`, JSON.stringify(buildMatchReportJson(),null,2), 'application/json;charset=utf-8');
      toast('Match report .json downloaded');
    } else if(act==='png'){
      btn.disabled=true;
      try{
        const blob=await renderMatchReportPng();
        if(!blob) throw new Error('Canvas export unavailable');
        downloadBlobFile(`${stem}.png`, blob);
        if(status) status.textContent='1200×675 summary card downloaded.';
        toast('Match report .png downloaded');
      }catch(err){ toast(`PNG export failed: ${err.message}`); }
      finally{ btn.disabled=false; }
    }
  });
}
function wireMatchReport(){
  $('#report-open-btn')?.addEventListener('click',openMatchReportModal);
  $('#report-copy-txt')?.addEventListener('click',async()=>{
    const ok=await copyTextToClipboard(buildMatchReportTxt());
    toast(ok?'Match report TXT copied':'Could not copy report');
  });
  $('#report-download-txt')?.addEventListener('click',()=>{
    downloadTextFile(`${reportFileStem()}.txt`, buildMatchReportTxt());
    toast('Match report .txt downloaded');
  });
  $('#report-download-json')?.addEventListener('click',()=>{
    downloadTextFile(`${reportFileStem()}.json`, JSON.stringify(buildMatchReportJson(),null,2), 'application/json;charset=utf-8');
    toast('Match report .json downloaded');
  });
  $('#report-download-png')?.addEventListener('click',async()=>{
    try{
      const blob=await renderMatchReportPng();
      if(!blob) throw new Error('Canvas export unavailable');
      downloadBlobFile(`${reportFileStem()}.png`, blob);
      toast('Match report .png downloaded');
    }catch(err){ toast(`PNG export failed: ${err.message}`); }
  });
}

/* ---- Customizable / Disableable Director Hotkeys (localStorage) ---- */
const HOTKEY_PREFS_KEY = 'pitchcast-hotkeys-v1';
const HOTKEY_DEFS = [
  {id:'clock', key:' ', label:'Start / pause match clock'},
  {id:'goal', key:'g', label:'Goal event (Shift = Away)'},
  {id:'yellow', key:'y', label:'Yellow card (Shift = Away)'},
  {id:'red', key:'r', label:'Red card (Shift = Away)'},
  {id:'offside', key:'o', label:'Offside flag (Shift = Away)'},
  {id:'wipe', key:'w', label:'Replay wipe'},
  {id:'clear', key:'c', label:'Clear all graphics'},
  {id:'lineupHome', key:'1', label:'Show Home XI'},
  {id:'lineupAway', key:'2', label:'Show Away XI'},
  {id:'lineupBoth', key:'3', label:'Show Both XI'},
];
function defaultHotkeyPrefs(){
  return { enabled:true, bindings:Object.fromEntries(HOTKEY_DEFS.map(d=>[d.id,d.key])), disabled:{} };
}
function loadHotkeyPrefs(){
  const base=defaultHotkeyPrefs();
  try{
    const raw=localStorage.getItem(HOTKEY_PREFS_KEY);
    if(!raw) return base;
    const parsed=JSON.parse(raw)||{};
    return {
      enabled:parsed.enabled!==false,
      bindings:{...base.bindings,...(isObj(parsed.bindings)?parsed.bindings:{})},
      disabled:isObj(parsed.disabled)?parsed.disabled:{},
    };
  }catch{ return base; }
}
function saveHotkeyPrefs(prefs){
  try{ localStorage.setItem(HOTKEY_PREFS_KEY, JSON.stringify(prefs)); syncPresetsToServer({hotkeys:prefs}); }
  catch{ toast('Could not save hotkey settings.'); }
  updateHotkeyLegend();
}
function hotkeyEnabled(prefs,id){ return !prefs.disabled?.[id]; }
function normalizeHotkeyKey(raw){
  const s=String(raw||'');
  if(s===' '||/^space(bar)?$/i.test(s)) return ' ';
  return s.length===1?s.toLowerCase():'';
}
function hotkeyDisplay(key){ return key===' '?'Space':String(key||'').toUpperCase(); }
function hotkeyCheatSheetGroups(prefs){
  const groups = { Match: [], Events: [], Overlays: [], Studio: [] };
  const place = (id, group, label, extra='') => {
    const key = prefs.bindings?.[id] || HOTKEY_DEFS.find(d=>d.id===id)?.key || '';
    const enabled = !!prefs.enabled && hotkeyEnabled(prefs,id) && !!key;
    groups[group].push({ label: label || HOTKEY_DEFS.find(d=>d.id===id)?.label || id, key: hotkeyDisplay(key), enabled, extra });
  };
  place('clock','Match','Start / pause match clock');
  place('goal','Events','Goal event','Shift = Away');
  place('yellow','Events','Yellow card','Shift = Away');
  place('red','Events','Red card','Shift = Away');
  place('offside','Events','Offside flag','Shift = Away');
  place('wipe','Overlays','Replay wipe');
  place('clear','Overlays','Clear all graphics');
  place('lineupHome','Overlays','Show Home XI');
  place('lineupAway','Overlays','Show Away XI');
  place('lineupBoth','Overlays','Show Both XI');
  // Studio has no registered global hotkeys yet; keep group visible for completeness.
  groups.Studio.push({ label:'(No studio hotkeys configured)', key:'—', enabled:false, extra:'', placeholder:true });
  return groups;
}
function closeHotkeyCheatSheet(){
  document.querySelector('.hotkeys-cheatsheet-modal')?.remove();
}
function openHotkeyCheatSheet(){
  const existing = document.querySelector('.hotkeys-cheatsheet-modal');
  if(existing){ existing.remove(); return; }
  const prefs = loadHotkeyPrefs();
  const groups = hotkeyCheatSheetGroups(prefs);
  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop hotkeys-cheatsheet-modal';
  const groupHtml = Object.entries(groups).map(([name, rows])=>`
    <div style="min-width:220px;flex:1">
      <div class="tiny muted" style="font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px">${esc(name)}</div>
      <div style="display:grid;gap:6px">
        ${rows.map(r=>`
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.03);opacity:${r.enabled || r.placeholder ? '1' : '.45'}">
            <span style="font-size:12px">${esc(r.label)}${r.extra?` <span class="tiny muted">(${esc(r.extra)})</span>`:''}</span>
            <span class="mono" style="font-size:11px;padding:2px 7px;border-radius:8px;border:1px solid var(--line);background:rgba(0,0,0,.2);white-space:nowrap">${esc(r.key)}${(!r.enabled && !r.placeholder)?' · off':''}</span>
          </div>`).join('')}
      </div>
    </div>`).join('');
  overlay.innerHTML = `<div class="modal" style="max-width:980px;width:min(980px,96vw)">
    <div class="modal-head"><h2>⌨ Keyboard Shortcuts</h2><button class="btn icon" id="hk-sheet-close">×</button></div>
    <div class="tiny muted" style="margin-bottom:10px">Shows your current saved bindings. Press <span class="mono">?</span> to toggle this sheet. Shortcuts are ignored while typing in fields.</div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start">${groupHtml}</div>
  </div>`;
  document.body.appendChild(overlay);
  const close = ()=>overlay.remove();
  overlay.querySelector('#hk-sheet-close')?.addEventListener('click', close);
  overlay.addEventListener('click', (e)=>{ if(e.target===overlay) close(); });
}
function updateHotkeyLegend(){
  const el=$('#hotkey-legend-text'); if(!el) return;
  const prefs=loadHotkeyPrefs();
  if(!prefs.enabled){ el.textContent='Hotkeys disabled — click Customize to re-enable.'; return; }
  const byKey={};
  HOTKEY_DEFS.forEach(d=>{
    if(hotkeyEnabled(prefs,d.id)&&prefs.bindings[d.id]){
      const k=prefs.bindings[d.id];
      (byKey[k]||(byKey[k]=[])).push(d.label.replace(' (Shift = Away)',''));
    }
  });
  const parts=Object.entries(byKey).map(([k,labels])=>`${hotkeyDisplay(k)}: ${labels[0]}`);
  el.textContent=(parts.join(' · ')||'No hotkeys enabled — click Customize.') + ' · ?: Shortcut sheet';
}
function openHotkeysModal(){
  const prefs=loadHotkeyPrefs();
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop hotkeys-modal';
  overlay.innerHTML=`<div class="modal">
    <div class="modal-head"><h2>⌨ Customize Hotkeys</h2><button class="btn icon" id="hk-close">×</button></div>
    <label class="check" style="margin-bottom:10px"><input type="checkbox" id="hk-global" ${prefs.enabled?'checked':''}> Enable keyboard shortcuts globally</label>
    <div class="tiny muted">Uncheck individual bindings to disable them, or press a new single key / Space. Saved on this browser.</div>
    <div class="hotkey-list">
      ${HOTKEY_DEFS.map(d=>`<div class="hotkey-row">
        <input type="checkbox" data-hk-toggle="${d.id}" ${hotkeyEnabled(prefs,d.id)?'checked':''} aria-label="Enable ${esc(d.label)}" style="width:auto">
        <span>${esc(d.label)}</span>
        <input type="text" data-hk-key="${d.id}" class="hotkey-key mono" maxlength="6" value="${esc(hotkeyDisplay(prefs.bindings[d.id]||d.key))}" aria-label="Key for ${esc(d.label)}">
      </div>`).join('')}
    </div>
    <div class="row" style="justify-content:space-between">
      <button class="btn sm" id="hk-reset">Reset defaults</button>
      <div class="row" style="gap:6px"><button class="btn sm" id="hk-cancel">Cancel</button><button class="btn primary" id="hk-save">Save hotkeys</button></div>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const close=()=>overlay.remove();
  $('#hk-close',overlay).onclick=close;
  $('#hk-cancel',overlay).onclick=close;
  overlay.onclick=(e)=>{ if(e.target===overlay) close(); };
  $('#hk-reset',overlay).onclick=()=>{ saveHotkeyPrefs(defaultHotkeyPrefs()); close(); toast('Hotkeys reset to defaults'); };
  $('#hk-save',overlay).onclick=()=>{
    const next={enabled:$('#hk-global',overlay).checked, bindings:{}, disabled:{}};
    HOTKEY_DEFS.forEach(d=>{
      const on=overlay.querySelector(`[data-hk-toggle="${d.id}"]`)?.checked;
      const key=normalizeHotkeyKey(overlay.querySelector(`[data-hk-key="${d.id}"]`)?.value);
      next.bindings[d.id]=key||d.key;
      if(!on) next.disabled[d.id]=true;
    });
    saveHotkeyPrefs(next);
    close();
    toast(next.enabled?'Hotkeys saved':'Hotkeys disabled');
  };
}

/* ============================================================
   OBS WEBSOCKET AUTO-BRIDGE (OBS v5 native WebSocket, zero deps)
   Disabled by default; fails silently with clear toast + dot.
   ============================================================ */
const OBS_WS_LS_KEY = 'pitchcast-obs-ws-bridge';
const OBS_WS_DEFAULTS = {
  enabled: false,
  url: 'ws://127.0.0.1:4455',
  password: '',
  replayScene: 'Replay Cam',
  liveScene: 'Live Cam',
  replaySecs: 6,
  saveOnGoal: false,
};
let obsBridgeCfg = loadObsBridgeCfg();
let obsReplayRunning = false;
let obsReplayToken = 0;
let obsSaveInFlight = false;
let obsTestBusy = false;
let obsAutoConnectTimer = null;
const obsNotifyRate = { msg: '', at: 0 };

function loadObsBridgeCfg() {
  try {
    const raw = JSON.parse(localStorage.getItem(OBS_WS_LS_KEY) || 'null');
    const cfg = { ...OBS_WS_DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    cfg.enabled = cfg.enabled === true;
    cfg.saveOnGoal = cfg.saveOnGoal === true;
    cfg.url = String(cfg.url || OBS_WS_DEFAULTS.url).trim();
    cfg.password = String(cfg.password ?? '');
    cfg.replayScene = String(cfg.replayScene ?? OBS_WS_DEFAULTS.replayScene);
    cfg.liveScene = String(cfg.liveScene ?? OBS_WS_DEFAULTS.liveScene);
    cfg.replaySecs = Math.max(1, Math.min(60, Math.round(Number(cfg.replaySecs) || OBS_WS_DEFAULTS.replaySecs)));
    return cfg;
  } catch {
    return { ...OBS_WS_DEFAULTS };
  }
}
function saveObsBridgeCfg() {
  try { localStorage.setItem(OBS_WS_LS_KEY, JSON.stringify(obsBridgeCfg)); } catch {}
}

function normalizeObsWsUrl(raw) {
  let s = String(raw || '').trim() || OBS_WS_DEFAULTS.url;
  if (!/^wss?:\/\//i.test(s)) s = 'ws://' + s.replace(/^\/+/, '');
  const u = new URL(s);
  if (u.protocol !== 'ws:' && u.protocol !== 'wss:') throw new Error('URL must start with ws:// or wss://');
  if (!u.port && u.protocol === 'ws:') {
    const authority = s.replace(/^wss?:\/\//i, '').split(/[/?#]/)[0];
    if (!authority.includes(':')) u.port = '4455';
  }
  return u.toString();
}

/* Pure-JS SHA-256 so OBS auth works over plain-HTTP LAN pages where crypto.subtle is unavailable. */
function sha256Bytes(input) {
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ];
  const len = input.length;
  const total = (((len + 9) + 63) & ~63);
  const msg = new Uint8Array(total);
  msg.set(input);
  msg[len] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 4294967296), false);
  dv.setUint32(total - 4, (len * 8) >>> 0, false);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (h + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
    }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
    h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  [h0,h1,h2,h3,h4,h5,h6,h7].forEach((v, i) => odv.setUint32(i * 4, v, false));
  return out;
}
function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str));
  const s = unescape(encodeURIComponent(String(str)));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function b64OfBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function obsAuthToken(password, salt, challenge) {
  const secretB64 = b64OfBytes(sha256Bytes(utf8Bytes(String(password) + String(salt))));
  return b64OfBytes(sha256Bytes(utf8Bytes(secretB64 + String(challenge))));
}

function createObsWsClient() {
  let sock = null;
  let identified = false;
  let status = 'off'; // off | connecting | connected | error
  let connectedUrl = '';
  let connectPromise = null;
  let connectSettle = null;
  let handshakeTimer = null;
  let reqSeq = 0;
  let lastCloseCode = 0;
  const pending = new Map();

  function clearHandshakeTimer() {
    if (handshakeTimer) { clearTimeout(handshakeTimer); handshakeTimer = null; }
  }
  function rejectAllPending(reason) {
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    pending.clear();
  }
  function setStatus(next) {
    status = next;
    renderObsBridgeStatus();
  }
  function closeSock(code = 1000, reason = 'client close') {
    clearHandshakeTimer();
    const s = sock;
    sock = null;
    identified = false;
    connectedUrl = '';
    rejectAllPending('OBS connection closed');
    if (s) {
      s.onopen = s.onmessage = s.onerror = s.onclose = null;
      try { s.close(code, reason); } catch {}
    }
    connectPromise = null;
    connectSettle = null;
  }
  function closeReasonFor(ev, targetUrl) {
    if (ev.code === 4009) return 'Wrong OBS WebSocket password (authentication failed)';
    if (ev.code === 4010) return 'OBS WebSocket RPC version not supported';
    if (ev.code === 4011) return 'OBS closed the WebSocket session';
    if (ev.code === 1000 || ev.code === 1005) return 'Connection closed by OBS';
    return `Cannot reach OBS at ${targetUrl} — enable WebSocket Server in OBS (Tools → WebSocket Server Settings)`;
  }

  function connect(opts = {}) {
    if (identified && sock && sock.readyState === WebSocket.OPEN) return Promise.resolve();
    if (connectPromise) return connectPromise;

    let url;
    try { url = normalizeObsWsUrl(opts.url || obsBridgeCfg.url); }
    catch (e) {
      setStatus('error');
      return Promise.reject(new Error('Invalid OBS WebSocket URL — use ws://host:port (e.g. ws://127.0.0.1:4455)'));
    }

    closeSock(1000, 'reconnect');
    setStatus('connecting');
    const timeoutMs = Math.max(1500, Number(opts.timeoutMs) || 6500);
    const password = String(opts.password !== undefined ? opts.password : obsBridgeCfg.password);

    connectPromise = new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearHandshakeTimer();
        connectPromise = null;
        connectSettle = null;
        if (err) reject(err); else resolve();
      };
      connectSettle = finish;

      let s;
      try { s = new WebSocket(url); }
      catch (e) {
        setStatus('error');
        finish(new Error('Could not open WebSocket: ' + (e?.message || e)));
        return;
      }
      sock = s;
      connectedUrl = url;

      handshakeTimer = setTimeout(() => {
        if (sock !== s) return;
        closeSock(1000, 'handshake timeout');
        setStatus('error');
        finish(new Error('OBS connection timed out — check the URL and that OBS WebSocket Server is running'));
      }, timeoutMs);

      s.onmessage = (ev) => {
        if (sock !== s) return;
        let msg;
        try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
        if (!msg || typeof msg !== 'object') return;
        if (msg.op === 0) {
          const d = msg.d || {};
          const identify = { rpcVersion: Math.min(Number(d.rpcVersion) || 1, 1), eventSubscriptions: 0 };
          if (d.authentication && d.authentication.salt && d.authentication.challenge) {
            identify.authentication = obsAuthToken(password, d.authentication.salt, d.authentication.challenge);
          }
          try { s.send(JSON.stringify({ op: 1, d: identify })); }
          catch { finish(new Error('Failed to send OBS Identify')); }
        } else if (msg.op === 2) {
          identified = true;
          lastCloseCode = 0;
          setStatus('connected');
          finish(null);
        } else if (msg.op === 7) {
          const d = msg.d || {};
          const entry = pending.get(d.requestId);
          if (!entry) return;
          clearTimeout(entry.timer);
          pending.delete(d.requestId);
          const st = d.requestStatus || {};
          if (st.result) {
            entry.resolve(d.responseData || {});
          } else {
            const err = new Error(st.comment || `OBS request failed (code ${st.code || 'unknown'})`);
            err.code = st.code;
            entry.reject(err);
          }
        }
      };

      s.onerror = () => { /* onclose always follows with the close code */ };

      s.onclose = (ev) => {
        if (sock !== s) return;
        lastCloseCode = ev.code || 0;
        const wasIdentified = identified;
        sock = null;
        identified = false;
        connectedUrl = '';
        const msg = closeReasonFor(ev, url);
        rejectAllPending(msg);
        setStatus(obsBridgeCfg.enabled || !wasIdentified ? 'error' : 'off');
        if (!wasIdentified) finish(new Error(msg));
        else if (obsBridgeCfg.enabled && lastCloseCode !== 4009 && lastCloseCode !== 4011) scheduleObsAutoConnect(4000);
      };
    });

    return connectPromise;
  }

  function disconnect() {
    lastCloseCode = 0;
    closeSock(1000, 'disabled');
    setStatus('off');
  }

  function request(requestType, requestData, timeoutMs = 6000) {
    if (!identified || !sock || sock.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Not connected to OBS — enable the bridge or click Test Connection'));
    }
    const requestId = `pc-${Date.now().toString(36)}-${(++reqSeq).toString(36)}`;
    const s = sock;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`OBS request timed out: ${requestType}`));
      }, Math.max(1000, timeoutMs));
      pending.set(requestId, { resolve, reject, timer });
      const payload = { op: 6, d: { requestType, requestId } };
      if (requestData && typeof requestData === 'object' && Object.keys(requestData).length) payload.d.requestData = requestData;
      try { s.send(JSON.stringify(payload)); }
      catch (e) {
        clearTimeout(timer);
        pending.delete(requestId);
        reject(new Error('Failed to send request to OBS'));
      }
    });
  }

  return {
    connect, disconnect, request,
    isConnected: () => !!(identified && sock && sock.readyState === WebSocket.OPEN),
    getStatus: () => status,
    getConnectedUrl: () => connectedUrl,
    getLastCloseCode: () => lastCloseCode,
  };
}

const obsWsClient = createObsWsClient();

function renderObsBridgeStatus(noteText, isErrorNote) {
  const dot = $('#obs-ws-dot');
  const label = $('#obs-ws-state-label');
  if (dot) {
    dot.classList.remove('is-on', 'is-connecting', 'is-err');
    const st = obsWsClient.getStatus();
    if (st === 'connected') dot.classList.add('is-on');
    else if (st === 'connecting' || (st === 'off' && obsBridgeCfg.enabled)) dot.classList.add('is-connecting');
    else if (st === 'error') dot.classList.add('is-err');
  }
  if (label) {
    const st = obsWsClient.getStatus();
    let text = 'Disabled';
    if (st === 'connected') text = obsBridgeCfg.enabled ? 'Connected' : 'Connected (off)';
    else if (st === 'connecting') text = 'Connecting…';
    else if (st === 'error') text = 'Offline';
    else if (obsBridgeCfg.enabled) text = 'Connecting…';
    if (label.textContent !== text) label.textContent = text;
  }
  if (noteText !== undefined) {
    const note = $('#obs-ws-note');
    if (note) {
      note.textContent = noteText;
      note.style.color = isErrorNote ? '#ff9aa5' : '';
    }
  }
}

function obsToast(msg) {
  try { toast(msg); } catch {}
}
function obsFail(msg, forceToast = true) {
  const clean = String(msg || 'OBS error').replace(/^OBS:\s*/i, '');
  const full = 'OBS: ' + clean;
  renderObsBridgeStatus(clean, true);
  const now = Date.now();
  if (forceToast || obsNotifyRate.msg !== full || now - obsNotifyRate.at > 15000) {
    obsNotifyRate.msg = full;
    obsNotifyRate.at = now;
    obsToast(full);
  }
}

function readObsBridgeForm() {
  const next = { ...obsBridgeCfg };
  const val = (id) => $(id)?.value;
  const chk = (id) => !!$(id)?.checked;
  if ($('#obs-ws-enabled')) next.enabled = chk('#obs-ws-enabled');
  if ($('#obs-ws-url')) next.url = String(val('#obs-ws-url') || '').trim();
  if ($('#obs-ws-password')) next.password = String(val('#obs-ws-password') || '');
  if ($('#obs-ws-replay-scene')) next.replayScene = String(val('#obs-ws-replay-scene') || '').trim();
  if ($('#obs-ws-live-scene')) next.liveScene = String(val('#obs-ws-live-scene') || '').trim();
  if ($('#obs-ws-save-on-goal')) next.saveOnGoal = chk('#obs-ws-save-on-goal');
  if ($('#obs-ws-replay-secs')) next.replaySecs = Math.max(1, Math.min(60, Math.round(Number(val('#obs-ws-replay-secs')) || 6)));
  obsBridgeCfg = next;
  saveObsBridgeCfg();
  renderObsBridgeStatus();
  return obsBridgeCfg;
}

function populateObsBridgeForm() {
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
  setChk('#obs-ws-enabled', obsBridgeCfg.enabled);
  setVal('#obs-ws-url', obsBridgeCfg.url);
  setVal('#obs-ws-password', obsBridgeCfg.password);
  setVal('#obs-ws-replay-scene', obsBridgeCfg.replayScene);
  setVal('#obs-ws-live-scene', obsBridgeCfg.liveScene);
  setChk('#obs-ws-save-on-goal', obsBridgeCfg.saveOnGoal);
  setVal('#obs-ws-replay-secs', obsBridgeCfg.replaySecs);
  renderObsBridgeStatus();
}

async function ensureObsConnected(timeoutMs = 6000) {
  if (obsWsClient.isConnected()) {
    const wantUrl = normalizeObsWsUrl(obsBridgeCfg.url);
    if (obsWsClient.getConnectedUrl() === wantUrl) return;
  }
  await obsWsClient.connect({ url: obsBridgeCfg.url, password: obsBridgeCfg.password, timeoutMs });
}

async function runObsBridgeTest() {
  if (obsTestBusy) return;
  obsTestBusy = true;
  const btn = $('#obs-ws-test');
  if (btn) { btn.disabled = true; btn.textContent = 'Testing…'; }
  readObsBridgeForm();
  renderObsBridgeStatus('Connecting to OBS…', false);
  try {
    obsWsClient.disconnect();
    await obsWsClient.connect({ url: obsBridgeCfg.url, password: obsBridgeCfg.password, timeoutMs: 6500 });
    const ver = await obsWsClient.request('GetVersion', {}, 5000);
    const msg = `Connected to OBS Studio ${ver.obsVersion || ''} (WebSocket ${ver.obsWebSocketVersion || '5.x'})`;
    renderObsBridgeStatus(msg, false);
    obsToast('OBS: ' + msg);
  } catch (err) {
    obsFail(err?.message || 'Connection failed');
  } finally {
    obsTestBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Test Connection'; }
    renderObsBridgeStatus();
  }
}

async function runObsSaveBuffer(manual) {
  if (!manual && !(obsBridgeCfg.enabled && obsBridgeCfg.saveOnGoal)) return;
  if (obsSaveInFlight) return;
  obsSaveInFlight = true;
  try {
    await ensureObsConnected(6000);
    await obsWsClient.request('SaveReplayBuffer', {}, 10000);
    renderObsBridgeStatus('Replay buffer saved in OBS.', false);
    obsToast('OBS: Replay buffer saved');
  } catch (err) {
    const msg = err?.code === 501 || err?.code === 500
      ? 'Replay Buffer is not running in OBS — start it in OBS Settings → Output → Replay Buffer'
      : (err?.message || 'Could not save replay buffer');
    obsFail(msg);
  } finally {
    obsSaveInFlight = false;
  }
}

function setObsReplayBtn() {
  const btn = $('#obs-ws-replay-switch');
  if (!btn) return;
  btn.textContent = obsReplayRunning ? 'Cut to Live Cam' : 'Replay Switch';
  btn.classList.toggle('bad', obsReplayRunning);
  btn.classList.toggle('primary', !obsReplayRunning);
}

async function runObsReplaySwitch() {
  readObsBridgeForm();
  const replayScene = String(obsBridgeCfg.replayScene || '').trim();
  const liveScene = String(obsBridgeCfg.liveScene || '').trim();

  if (obsReplayRunning) {
    // Second click cuts straight back to Live Cam.
    obsReplayToken++;
    obsReplayRunning = false;
    setObsReplayBtn();
    try {
      await ensureObsConnected(5000);
      await obsWsClient.request('SetCurrentProgramScene', { sceneName: liveScene }, 5000);
      renderObsBridgeStatus(`Cut back to Live Cam (${liveScene}).`, false);
      obsToast(`OBS: Back on Live Cam (${liveScene})`);
    } catch (err) {
      obsFail(`Could not switch to "${liveScene}": ${err?.message || 'OBS error'}`);
    }
    return;
  }

  if (!replayScene || !liveScene) {
    obsFail('Enter both Replay Cam and Live Cam scene names in the OBS Auto-Bridge panel');
    return;
  }

  obsReplayRunning = true;
  const myToken = ++obsReplayToken;
  setObsReplayBtn();
  try {
    await ensureObsConnected(6500);
    if (obsReplayToken !== myToken) return;

    // Step 1: Replay Buffer (switch OBS program to Replay Cam scene)
    renderObsBridgeStatus(`Switching to Replay Buffer (${replayScene})…`, false);
    await obsWsClient.request('SetCurrentProgramScene', { sceneName: replayScene }, 5000);
    if (obsReplayToken !== myToken) return;

    // Step 2: Wait (replay hold duration, interruptible via Cut to Live Cam)
    const endAt = Date.now() + obsBridgeCfg.replaySecs * 1000;
    while (Date.now() < endAt && obsReplayToken === myToken) {
      const secsLeft = Math.max(1, Math.ceil((endAt - Date.now()) / 1000));
      renderObsBridgeStatus(`On Replay Buffer (${replayScene}) · Live Cam in ${secsLeft}s`, false);
      await new Promise((r) => setTimeout(r, Math.min(200, Math.max(20, endAt - Date.now()))));
    }
    if (obsReplayToken !== myToken) return;

    // Step 3: Live Cam (switch OBS program back to Live Cam scene)
    renderObsBridgeStatus(`Returning to Live Cam (${liveScene})…`, false);
    await obsWsClient.request('SetCurrentProgramScene', { sceneName: liveScene }, 5000);
    renderObsBridgeStatus(`Replay complete — Live Cam (${liveScene}) is live.`, false);
    obsToast('OBS: Replay finished — back on Live Cam');
  } catch (err) {
    if (obsReplayToken === myToken) {
      const msg = err?.message || 'OBS replay switch failed';
      obsFail(msg.includes('scene') || err?.code === 600
        ? `Scene error during replay switch (${msg}) — check scene names exist in OBS`
        : msg);
    }
  } finally {
    if (obsReplayToken === myToken) {
      obsReplayRunning = false;
      setObsReplayBtn();
    }
  }
}

function obsBridgeOnGoal() {
  try {
    if (!obsBridgeCfg.enabled || !obsBridgeCfg.saveOnGoal) return;
    runObsSaveBuffer(false).catch(() => {});
  } catch { /* never break goal graphics */ }
}

function scheduleObsAutoConnect(delayMs = 1200) {
  if (obsAutoConnectTimer) clearTimeout(obsAutoConnectTimer);
  obsAutoConnectTimer = null;
  if (!obsBridgeCfg.enabled) return;
  obsAutoConnectTimer = setTimeout(async () => {
    obsAutoConnectTimer = null;
    if (!obsBridgeCfg.enabled || obsWsClient.isConnected()) return;
    // Do not hammer OBS when the password was rejected or session was kicked.
    if (obsWsClient.getLastCloseCode() === 4009 || obsWsClient.getLastCloseCode() === 4011) return;
    try {
      await obsWsClient.connect({ timeoutMs: 6000 });
      if (!obsReplayRunning) renderObsBridgeStatus('Connected to OBS.', false);
    } catch {
      // Background auto-connect fails silently to the status dot.
      renderObsBridgeStatus();
      scheduleObsAutoConnect(10000);
    }
  }, delayMs);
}

function wireObsBridge() {
  if (!$('#obs-bridge-card')) return;
  populateObsBridgeForm();
  setObsReplayBtn();

  $('#obs-ws-enabled')?.addEventListener('change', () => {
    const enabled = $('#obs-ws-enabled').checked;
    readObsBridgeForm();
    if (enabled) {
      renderObsBridgeStatus('Connecting to OBS…', false);
      ensureObsConnected(6500).then(() => {
        renderObsBridgeStatus('Connected to OBS.', false);
        obsToast('OBS bridge connected');
      }).catch((err) => {
        obsFail(err?.message || 'Connection failed');
      });
    } else {
      obsReplayToken++;
      obsReplayRunning = false;
      setObsReplayBtn();
      if (obsAutoConnectTimer) { clearTimeout(obsAutoConnectTimer); obsAutoConnectTimer = null; }
      obsWsClient.disconnect();
      renderObsBridgeStatus('OBS bridge disabled.', false);
    }
  });

  ['#obs-ws-url', '#obs-ws-password'].forEach((sel) => {
    $(sel)?.addEventListener('change', () => {
      const prevUrl = obsBridgeCfg.url, prevPass = obsBridgeCfg.password;
      readObsBridgeForm();
      if ((prevUrl !== obsBridgeCfg.url || prevPass !== obsBridgeCfg.password) && obsBridgeCfg.enabled) {
        obsWsClient.disconnect();
        ensureObsConnected(6500).catch((err) => obsFail(err?.message || 'Reconnect failed', false));
      }
    });
  });
  ['#obs-ws-replay-scene', '#obs-ws-live-scene', '#obs-ws-save-on-goal', '#obs-ws-replay-secs'].forEach((sel) => {
    $(sel)?.addEventListener('change', () => readObsBridgeForm());
  });

  $('#obs-ws-test')?.addEventListener('click', () => { runObsBridgeTest(); });
  $('#obs-ws-save-now')?.addEventListener('click', () => { runObsSaveBuffer(true); });
  $('#obs-ws-replay-switch')?.addEventListener('click', () => { runObsReplaySwitch(); });

  window.addEventListener('beforeunload', () => { try { obsWsClient.disconnect(); } catch {} });
  scheduleObsAutoConnect(1000);
}

/* Boot: Director Deck only. State, sync, clock loop and skin tokens come from public/shared.js. */
document.getElementById('app').innerHTML = directorTemplate();
PC.hydrateForPage();
wireDirector();
wireObsBridge();
wireUpdateNotifications();
PC.registerServiceWorker();
void hydratePresetsFromServer();
